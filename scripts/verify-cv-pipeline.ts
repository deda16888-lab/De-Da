import 'dotenv/config';
import assert from 'node:assert/strict';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import mammoth from 'mammoth';
import ExcelJS from 'exceljs';
import {
  extractCvWithGemini,
  sanitizeDocxHtml,
} from '../src/server/geminiExtractor.ts';
import {
  createCandidateWithDetails,
  deleteCandidatePermanently,
  findDuplicates,
  getCandidateById,
  getCandidateFile,
  listAndSearchCandidates,
} from '../src/db/candidates.ts';
import { buildCandidatesWorkbook } from '../src/server/excelExport.ts';
import { CvExtractionPayload, CvExtractionSchema } from '../src/shared/cvTypes.ts';

async function buildSampleDocx(lines: string[]): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: lines.map(
          (line) =>
            new Paragraph({
              children: [new TextRun(line)],
            })
        ),
      },
    ],
  });
  return await Packer.toBuffer(doc);
}

async function runTests() {
  console.log('1. Building sample English and Khmer DOCX CVs...');
  const englishBuffer = await buildSampleDocx([
    'CURRICULUM VITAE',
    'Name: Sokha Chan',
    'Gender: Female',
    'Date of Birth: 1998-05-14',
    'Phone: +855 12 889 900',
    'Email: sokha.chan.test@example.com',
    'EDUCATION: Bachelor of Science in Accounting, National University of Management (2016 - 2020)',
    'EXPERIENCE: Senior Accountant at ACLEDA Bank Plc. (2021-02 - present)',
  ]);

  const khmerBuffer = await buildSampleDocx([
    'ប្រវត្តិរូបសង្ខេប (CURRICULUM VITAE)',
    'គោត្តនាម និងនាម: សុខ វិបុល (Sok Vibol)',
    'ភេទ: ប្រុស',
    'លេខទូរស័ព្ទ: ០១២ ៨៨៩ ៩០០',
    'អ៊ីមែល: vibol.sok.test@example.com',
    'កម្រិតវប្បធម៌: បរិញ្ញាបត្រ វិទ្យាសាស្ត្រកុំព្យូទ័រ នៅសាកលវិទ្យាល័យភូមិន្ទភ្នំពេញ (2014 - 2018)',
  ]);

  console.log('2. Verifying DOCX text & sanitized HTML extraction (English + Khmer)...');
  const enDocxText = (await mammoth.extractRawText({ buffer: englishBuffer })).value;
  const khDocxText = (await mammoth.extractRawText({ buffer: khmerBuffer })).value;
  const khDocxHtml = sanitizeDocxHtml(
    (await mammoth.convertToHtml({ buffer: khmerBuffer })).value
  );
  assert.ok(enDocxText.includes('Sokha Chan'));
  assert.ok(khDocxText.includes('សុខ វិបុល'));
  assert.ok(khDocxHtml.includes('ប្រវត្តិរូបសង្ខេប'));

  console.log('3. Verifying strict JSON extraction schema validation...');
  const badJson = { identity: { firstName: 'Bad' }, education: 'not-an-array' };
  const badCheck = CvExtractionSchema.safeParse(badJson);
  assert.equal(badCheck.success, false, 'Malformed JSON must fail schema validation');

  let enPayload: CvExtractionPayload;
  let khPayload: CvExtractionPayload;

  if (process.env.GEMINI_API_KEY) {
    console.log('   GEMINI_API_KEY detected -> running live Gemini extraction...');
    enPayload = (
      await extractCvWithGemini({
        buffer: englishBuffer,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileName: 'sokha_chan_en.docx',
      })
    ).data;
    khPayload = (
      await extractCvWithGemini({
        buffer: khmerBuffer,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileName: 'sok_vibol_kh.docx',
      })
    ).data;
  } else {
    console.log('   Using structured English & Khmer extraction fixtures (no GEMINI_API_KEY in CLI shell)...');
    enPayload = CvExtractionSchema.parse({
      identity: {
        firstName: 'Sokha',
        lastName: 'Chan',
        firstNameKh: 'សុខា',
        lastNameKh: 'ចាន់',
        gender: 'F',
        title: 'Senior Accountant',
        dateOfBirth: '1998-05-14',
        maritalStatus: 'Single',
        nationality: 'Cambodian',
        phone: '+855 12 889 900',
        email: 'sokha.chan.test@example.com',
        currentAddress: '#45, St. 271, Phnom Penh',
        permanentAddress: 'Kandal Province',
      },
      education: [
        {
          type: 'Bachelor',
          school: 'National University of Management',
          major: 'Accounting',
          result: 'GPA 3.7',
          startDate: '2016',
          endDate: '2020',
        },
      ],
      languages: [
        { language: 'Khmer', speaking: 'Native', listening: 'Native', reading: 'Native', writing: 'Native' },
        { language: 'English', speaking: 'Fluent', listening: 'Fluent', reading: 'Fluent', writing: 'Fluent' },
      ],
      skills: ['QuickBooks', 'Advanced Excel', 'Tax Compliance'],
      training: [
        {
          topic: 'Cambodian Tax Law Update',
          provider: 'CamEd Business School',
          fromDate: '2022-03',
          toDate: '2022-04',
          place: 'Phnom Penh',
        },
      ],
      experience: [
        {
          fromDate: '2021-02',
          toDate: 'present',
          company: 'ACLEDA Bank Plc.',
          jobTitle: 'Senior Accountant',
          duties: 'Prepare monthly financial statements and payroll.',
        },
      ],
      references: [
        {
          name: 'Dara Vann',
          company: 'ACLEDA Bank Plc.',
          occupation: 'Finance Manager',
          phone1: '012 555 444',
          phone2: null,
          email: 'dara.vann@example.com',
          address: 'Phnom Penh',
        },
      ],
    });

    khPayload = CvExtractionSchema.parse({
      identity: {
        firstName: 'Vibol',
        lastName: 'Sok',
        firstNameKh: 'វិបុល',
        lastNameKh: 'សុខ',
        gender: 'M',
        title: 'អ្នកអភិវឌ្ឍន៍កម្មវិធី',
        dateOfBirth: '1995-11-20',
        maritalStatus: 'នៅលីវ',
        nationality: 'ខ្មែរ',
        phone: '០១២ ៨៨៩ ៩០០',
        email: 'vibol.sok.test@example.com',
        currentAddress: 'ភ្នំពេញ',
        permanentAddress: 'កំពង់ចាម',
      },
      education: [
        {
          type: 'បរិញ្ញាបត្រ',
          school: 'សាកលវិទ្យាល័យភូមិន្ទភ្នំពេញ',
          major: 'វិទ្យាសាស្ត្រកុំព្យូទ័រ',
          result: 'ល្អ',
          startDate: '2014',
          endDate: '2018',
        },
      ],
      languages: [
        { language: 'ភាសាខ្មែរ', speaking: 'ល្អណាស់', listening: 'ល្អណាស់', reading: 'ល្អណាស់', writing: 'ល្អណាស់' },
      ],
      skills: ['TypeScript', 'PostgreSQL', 'ការគ្រប់គ្រងទិន្នន័យ'],
      training: [
        {
          topic: 'ការគ្រប់គ្រងគម្រោង Agile',
          provider: 'វិទ្យាស្ថានបច្ចេកវិទ្យាកម្ពុជា',
          fromDate: '2021-06',
          toDate: '2021-08',
          place: 'ភ្នំពេញ',
        },
      ],
      experience: [
        {
          fromDate: '2020-01',
          toDate: 'present',
          company: 'Smart Axiata',
          jobTitle: 'Software Developer',
          duties: 'អភិវឌ្ឍប្រព័ន្ធគ្រប់គ្រងទិន្នន័យ',
        },
      ],
      references: [
        {
          name: 'កែវ សម្បត្តិ',
          company: 'Smart Axiata',
          occupation: 'ប្រធានផ្នែកបច្ចេកវិទ្យា',
          phone1: '099 777 666',
          phone2: null,
          email: null,
          address: 'ភ្នំពេញ',
        },
      ],
    });
  }

  console.log('4. Saving both candidates + original DOCX files to PostgreSQL...');
  const createdEn = await createCandidateWithDetails({
    payload: enPayload,
    file: {
      fileName: 'sokha_chan_en.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      fileSize: englishBuffer.length,
      fileData: englishBuffer.toString('base64'),
      docxHtml: null,
    },
    createdByUid: 'test-runner-uid',
  });

  const createdKh = await createCandidateWithDetails({
    payload: khPayload,
    file: {
      fileName: 'sok_vibol_kh.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      fileSize: khmerBuffer.length,
      fileData: khmerBuffer.toString('base64'),
      docxHtml: khDocxHtml,
    },
    createdByUid: 'test-runner-uid',
  });

  try {
    console.log('5. Verifying duplicate detection across +855, 0xx, and Khmer digits...');
    const dupes = await findDuplicates({ phone: '012 889 900' });
    assert.ok(dupes.length >= 2, `Expected >=2 duplicate matches, got ${dupes.length}`);

    console.log('6. Verifying Khmer Unicode & English search filters...');
    const khSearch = await listAndSearchCandidates({ q: 'ភូមិន្ទភ្នំពេញ' });
    assert.ok(khSearch.some((c) => c.id === createdKh.id), 'Khmer school search matched');

    const enFilter = await listAndSearchCandidates({
      company: 'ACLEDA',
      gender: 'F',
    });
    assert.ok(enFilter.some((c) => c.id === createdEn.id), 'Company + gender filter matched');

    console.log('7. Verifying 6-sheet Excel export with Khmer Unicode & wrapped cells...');
    const xlsxBuffer = await buildCandidatesWorkbook([createdEn, createdKh]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuffer as unknown as ArrayBuffer);

    const sheetNames = wb.worksheets.map((s) => s.name);
    assert.deepEqual(sheetNames, [
      'Summary',
      'Education',
      'Experience',
      'Languages',
      'Training',
      'References',
    ]);

    const summary = wb.getWorksheet('Summary')!;
    assert.equal(summary.rowCount, 3);
    assert.equal(summary.getRow(2).getCell(7).alignment?.wrapText, true);
    assert.ok(String(summary.getRow(3).getCell(2).value).includes('វិបុល'));
    assert.ok(
      String(summary.getRow(2).getCell(7).value).includes(
        'National University of Management - Accounting (2016 - 2020)'
      )
    );
    assert.ok(
      String(summary.getRow(2).getCell(8).value).includes(
        'ACLEDA Bank Plc. - Senior Accountant (2021-02 - present)'
      )
    );

    console.log('8. Verifying original CV retrieval & permanent cascade delete...');
    const storedFile = await getCandidateFile(createdEn.id);
    assert.ok(storedFile && storedFile.fileName === 'sokha_chan_en.docx');

    assert.equal(await deleteCandidatePermanently(createdEn.id), true);
    assert.equal(await deleteCandidatePermanently(createdKh.id), true);
    assert.equal(await getCandidateById(createdEn.id), null);
    assert.equal(await getCandidateFile(createdEn.id), null);

    console.log('ALL END-TO-END VERIFICATION CHECKS PASSED!');
  } finally {
    await deleteCandidatePermanently(createdEn.id).catch(() => {});
    await deleteCandidatePermanently(createdKh.id).catch(() => {});
  }
}

runTests().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
