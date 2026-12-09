import ExcelJS from 'exceljs';
import { CandidateRecord } from '../shared/cvTypes.ts';

function formatSex(gender: string | null): string {
  if (!gender) return '';
  const g = gender.trim().toLowerCase();
  if (g === 'f' || g === 'female' || g === 'ស្រី') return 'F';
  if (g === 'm' || g === 'male' || g === 'ប្រុស') return 'M';
  return gender.trim();
}

function formatNameKh(c: CandidateRecord): string {
  return [c.identity.firstNameKh, c.identity.lastNameKh].filter(Boolean).join(' ').trim();
}

function formatNameEn(c: CandidateRecord): string {
  return [c.identity.firstName, c.identity.lastName].filter(Boolean).join(' ').trim();
}

function formatDisplayName(c: CandidateRecord): string {
  const en = formatNameEn(c);
  const kh = formatNameKh(c);
  if (en && kh) return `${en} (${kh})`;
  return en || kh || `Candidate #${c.id}`;
}

function formatEducationLine(edu: CandidateRecord['education'][number]): string {
  const school = edu.school?.trim() || 'Unknown School';
  const major = edu.major?.trim() || edu.type?.trim() || '';
  const years = [edu.startDate, edu.endDate].filter(Boolean).join(' - ');
  const base = major ? `${school} - ${major}` : school;
  return years ? `${base} (${years})` : base;
}

function formatExperienceLine(exp: CandidateRecord['experience'][number]): string {
  const company = exp.company?.trim() || 'Unknown Company';
  const position = exp.jobTitle?.trim() || '';
  const dates = [exp.fromDate, exp.toDate].filter(Boolean).join(' - ');
  const base = position ? `${company} - ${position}` : company;
  return dates ? `${base} (${dates})` : base;
}

function formatLanguageLine(lang: CandidateRecord['languages'][number]): string {
  const name = lang.language?.trim() || 'Unknown';
  const parts = [
    lang.speaking ? `S: ${lang.speaking}` : null,
    lang.listening ? `L: ${lang.listening}` : null,
    lang.reading ? `R: ${lang.reading}` : null,
    lang.writing ? `W: ${lang.writing}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? `${name} (${parts.join(', ')})` : name;
}

function styleHeaderRow(sheet: ExcelJS.Worksheet) {
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  const header = sheet.getRow(1);
  header.height = 28;
  header.eachCell((cell) => {
    cell.font = {
      name: 'Noto Sans Khmer',
      size: 10,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'left',
      wrapText: true,
    };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
}

function styleDataRow(row: ExcelJS.Row, minLines = 1) {
  let maxLines = minLines;
  row.eachCell((cell) => {
    cell.font = {
      name: 'Noto Sans Khmer',
      size: 10,
      color: { argb: 'FF0F172A' },
    };
    cell.alignment = {
      vertical: 'top',
      horizontal: 'left',
      wrapText: true,
    };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    };
    const val = cell.value ? String(cell.value) : '';
    const lineCount = val.split('\n').reduce((acc, line) => {
      return acc + Math.max(1, Math.ceil(line.length / 42));
    }, 0);
    if (lineCount > maxLines) maxLines = lineCount;
  });
  row.height = Math.max(22, maxLines * 16 + 8);
}

export async function buildCandidatesWorkbook(
  candidatesList: CandidateRecord[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Talenta KH Recruiter Workspace';
  workbook.created = new Date();

  // 1. Summary Sheet
  const summarySheet = workbook.addWorksheet('Summary');
  summarySheet.columns = [
    { header: 'Candidate ID', key: 'candidateId', width: 14 },
    { header: 'Name in Khmer', key: 'nameKh', width: 26 },
    { header: 'Name in English', key: 'nameEn', width: 26 },
    { header: 'Sex (F/M)', key: 'sex', width: 12 },
    { header: 'DOB', key: 'dob', width: 15 },
    { header: 'Phone', key: 'phone', width: 20 },
    { header: 'Higher Education', key: 'education', width: 44 },
    { header: 'Experience', key: 'experience', width: 46 },
    { header: 'Skills', key: 'skills', width: 32 },
    { header: 'Languages', key: 'languages', width: 34 },
  ];
  styleHeaderRow(summarySheet);

  for (const c of candidatesList) {
    const eduText = c.education.map(formatEducationLine).join('\n');
    const expText = c.experience.map(formatExperienceLine).join('\n');
    const skillsText = c.skills.join('\n');
    const langText = c.languages.map(formatLanguageLine).join('\n');

    const row = summarySheet.addRow({
      candidateId: c.id,
      nameKh: formatNameKh(c),
      nameEn: formatNameEn(c),
      sex: formatSex(c.identity.gender),
      dob: c.identity.dateOfBirth ?? '',
      phone: c.identity.phone ?? '',
      education: eduText,
      experience: expText,
      skills: skillsText,
      languages: langText,
    });
    styleDataRow(row);
  }

  // 2. Education Sheet
  const eduSheet = workbook.addWorksheet('Education');
  eduSheet.columns = [
    { header: 'Candidate ID', key: 'candidateId', width: 14 },
    { header: 'Candidate Name', key: 'candidateName', width: 28 },
    { header: 'Type', key: 'type', width: 18 },
    { header: 'School', key: 'school', width: 32 },
    { header: 'Major', key: 'major', width: 28 },
    { header: 'Result', key: 'result', width: 16 },
    { header: 'Start Date', key: 'startDate', width: 15 },
    { header: 'End Date', key: 'endDate', width: 15 },
  ];
  styleHeaderRow(eduSheet);

  for (const c of candidatesList) {
    const candidateName = formatDisplayName(c);
    for (const e of c.education) {
      const row = eduSheet.addRow({
        candidateId: c.id,
        candidateName,
        type: e.type ?? '',
        school: e.school ?? '',
        major: e.major ?? '',
        result: e.result ?? '',
        startDate: e.startDate ?? '',
        endDate: e.endDate ?? '',
      });
      styleDataRow(row);
    }
  }

  // 3. Experience Sheet
  const expSheet = workbook.addWorksheet('Experience');
  expSheet.columns = [
    { header: 'Candidate ID', key: 'candidateId', width: 14 },
    { header: 'Candidate Name', key: 'candidateName', width: 28 },
    { header: 'Company', key: 'company', width: 30 },
    { header: 'Job Title', key: 'jobTitle', width: 28 },
    { header: 'From Date', key: 'fromDate', width: 15 },
    { header: 'To Date', key: 'toDate', width: 15 },
    { header: 'Duties', key: 'duties', width: 52 },
  ];
  styleHeaderRow(expSheet);

  for (const c of candidatesList) {
    const candidateName = formatDisplayName(c);
    for (const ex of c.experience) {
      const row = expSheet.addRow({
        candidateId: c.id,
        candidateName,
        company: ex.company ?? '',
        jobTitle: ex.jobTitle ?? '',
        fromDate: ex.fromDate ?? '',
        toDate: ex.toDate ?? '',
        duties: ex.duties ?? '',
      });
      styleDataRow(row);
    }
  }

  // 4. Languages Sheet
  const langSheet = workbook.addWorksheet('Languages');
  langSheet.columns = [
    { header: 'Candidate ID', key: 'candidateId', width: 14 },
    { header: 'Candidate Name', key: 'candidateName', width: 28 },
    { header: 'Language', key: 'language', width: 22 },
    { header: 'Speaking', key: 'speaking', width: 18 },
    { header: 'Listening', key: 'listening', width: 18 },
    { header: 'Reading', key: 'reading', width: 18 },
    { header: 'Writing', key: 'writing', width: 18 },
  ];
  styleHeaderRow(langSheet);

  for (const c of candidatesList) {
    const candidateName = formatDisplayName(c);
    for (const l of c.languages) {
      const row = langSheet.addRow({
        candidateId: c.id,
        candidateName,
        language: l.language ?? '',
        speaking: l.speaking ?? '',
        listening: l.listening ?? '',
        reading: l.reading ?? '',
        writing: l.writing ?? '',
      });
      styleDataRow(row);
    }
  }

  // 5. Training Sheet
  const trainSheet = workbook.addWorksheet('Training');
  trainSheet.columns = [
    { header: 'Candidate ID', key: 'candidateId', width: 14 },
    { header: 'Candidate Name', key: 'candidateName', width: 28 },
    { header: 'Topic', key: 'topic', width: 34 },
    { header: 'Provider', key: 'provider', width: 28 },
    { header: 'From Date', key: 'fromDate', width: 15 },
    { header: 'To Date', key: 'toDate', width: 15 },
    { header: 'Place', key: 'place', width: 22 },
  ];
  styleHeaderRow(trainSheet);

  for (const c of candidatesList) {
    const candidateName = formatDisplayName(c);
    for (const t of c.training) {
      const row = trainSheet.addRow({
        candidateId: c.id,
        candidateName,
        topic: t.topic ?? '',
        provider: t.provider ?? '',
        fromDate: t.fromDate ?? '',
        toDate: t.toDate ?? '',
        place: t.place ?? '',
      });
      styleDataRow(row);
    }
  }

  // 6. References Sheet
  const refSheet = workbook.addWorksheet('References');
  refSheet.columns = [
    { header: 'Candidate ID', key: 'candidateId', width: 14 },
    { header: 'Candidate Name', key: 'candidateName', width: 28 },
    { header: 'Reference Name', key: 'name', width: 26 },
    { header: 'Company', key: 'company', width: 26 },
    { header: 'Occupation', key: 'occupation', width: 24 },
    { header: 'Phone 1', key: 'phone1', width: 18 },
    { header: 'Phone 2', key: 'phone2', width: 18 },
    { header: 'Email', key: 'email', width: 26 },
    { header: 'Address', key: 'address', width: 34 },
  ];
  styleHeaderRow(refSheet);

  for (const c of candidatesList) {
    const candidateName = formatDisplayName(c);
    for (const r of c.references) {
      const row = refSheet.addRow({
        candidateId: c.id,
        candidateName,
        name: r.name ?? '',
        company: r.company ?? '',
        occupation: r.occupation ?? '',
        phone1: r.phone1 ?? '',
        phone2: r.phone2 ?? '',
        email: r.email ?? '',
        address: r.address ?? '',
      });
      styleDataRow(row);
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
