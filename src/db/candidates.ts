import { asc, desc, eq, inArray, ne, and, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  candidateFiles,
  candidates,
  education,
  experience,
  languages,
  references,
  skills,
  training,
} from './schema.ts';
import {
  CandidateRecord,
  CvExtractionPayload,
  DuplicateMatch,
} from '../shared/cvTypes.ts';

const KHMER_DIGITS: Record<string, string> = {
  '០': '0',
  '១': '1',
  '២': '2',
  '៣': '3',
  '៤': '4',
  '៥': '5',
  '៦': '6',
  '៧': '7',
  '៨': '8',
  '៩': '9',
};

export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const ascii = phone.replace(/[០-៩]/g, (ch) => KHMER_DIGITS[ch] ?? ch);
  let digits = ascii.replace(/\D/g, '');
  if (!digits) return null;
  // Normalize Cambodian international prefix (+855 / 855) to leading 0
  if (digits.startsWith('855') && digits.length >= 11) {
    digits = '0' + digits.slice(3);
  }
  return digits.length >= 6 ? digits : null;
}

export function normalizeEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.includes('@') ? trimmed : null;
}

export interface SearchFilters {
  q?: string;
  name?: string;
  phone?: string;
  skill?: string;
  school?: string;
  company?: string;
  position?: string;
  gender?: string;
}

export async function findDuplicates(params: {
  phone?: string | null;
  email?: string | null;
  excludeCandidateId?: number;
}): Promise<DuplicateMatch[]> {
  const normPhone = normalizePhone(params.phone);
  const normEmail = normalizeEmail(params.email);

  if (!normPhone && !normEmail) {
    return [];
  }

  try {
    const conditions = [];
    if (normPhone) {
      conditions.push(eq(candidates.normalizedPhone, normPhone));
    }
    if (normEmail) {
      conditions.push(eq(candidates.normalizedEmail, normEmail));
    }

    const whereClause =
      params.excludeCandidateId !== undefined
        ? and(or(...conditions), ne(candidates.id, params.excludeCandidateId))
        : or(...conditions);

    const matches = await db
      .select({
        id: candidates.id,
        firstName: candidates.firstName,
        lastName: candidates.lastName,
        firstNameKh: candidates.firstNameKh,
        lastNameKh: candidates.lastNameKh,
        phone: candidates.phone,
        normalizedPhone: candidates.normalizedPhone,
        email: candidates.email,
        normalizedEmail: candidates.normalizedEmail,
      })
      .from(candidates)
      .where(whereClause);

    return matches.map((m) => {
      const matchReasons: ('phone' | 'email')[] = [];
      if (normPhone && m.normalizedPhone === normPhone) matchReasons.push('phone');
      if (normEmail && m.normalizedEmail === normEmail) matchReasons.push('email');
      return {
        id: m.id,
        firstName: m.firstName,
        lastName: m.lastName,
        firstNameKh: m.firstNameKh,
        lastNameKh: m.lastNameKh,
        phone: m.phone,
        email: m.email,
        matchReasons,
      };
    });
  } catch (error) {
    console.error('Failed to check duplicate candidates:', error);
    throw new Error('Failed to check for duplicate candidates.', { cause: error });
  }
}

export async function createCandidateWithDetails(params: {
  payload: CvExtractionPayload;
  file?: {
    fileName: string;
    mimeType: string;
    fileSize: number;
    fileData: string;
    docxHtml: string | null;
  };
  createdByUid: string;
}): Promise<CandidateRecord> {
  const { payload, file, createdByUid } = params;
  const iden = payload.identity;

  try {
    const createdId = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(candidates)
        .values({
          firstName: iden.firstName,
          lastName: iden.lastName,
          firstNameKh: iden.firstNameKh,
          lastNameKh: iden.lastNameKh,
          gender: iden.gender,
          title: iden.title,
          dateOfBirth: iden.dateOfBirth,
          maritalStatus: iden.maritalStatus,
          nationality: iden.nationality,
          phone: iden.phone,
          normalizedPhone: normalizePhone(iden.phone),
          email: iden.email,
          normalizedEmail: normalizeEmail(iden.email),
          currentAddress: iden.currentAddress,
          permanentAddress: iden.permanentAddress,
          createdByUid,
        })
        .returning({ id: candidates.id });

      const candidateId = inserted.id;

      if (file) {
        await tx.insert(candidateFiles).values({
          candidateId,
          fileName: file.fileName,
          mimeType: file.mimeType,
          fileSize: file.fileSize,
          fileData: file.fileData,
          docxHtml: file.docxHtml,
        });
      }

      if (payload.education.length > 0) {
        await tx.insert(education).values(
          payload.education.map((e, idx) => ({
            candidateId,
            type: e.type,
            school: e.school,
            major: e.major,
            result: e.result,
            startDate: e.startDate,
            endDate: e.endDate,
            sortOrder: idx,
          }))
        );
      }

      if (payload.languages.length > 0) {
        await tx.insert(languages).values(
          payload.languages.map((l, idx) => ({
            candidateId,
            language: l.language,
            speaking: l.speaking,
            listening: l.listening,
            reading: l.reading,
            writing: l.writing,
            sortOrder: idx,
          }))
        );
      }

      if (payload.skills.length > 0) {
        await tx.insert(skills).values(
          payload.skills.map((s, idx) => ({
            candidateId,
            name: s,
            sortOrder: idx,
          }))
        );
      }

      if (payload.training.length > 0) {
        await tx.insert(training).values(
          payload.training.map((t, idx) => ({
            candidateId,
            topic: t.topic,
            provider: t.provider,
            fromDate: t.fromDate,
            toDate: t.toDate,
            place: t.place,
            sortOrder: idx,
          }))
        );
      }

      if (payload.experience.length > 0) {
        await tx.insert(experience).values(
          payload.experience.map((ex, idx) => ({
            candidateId,
            fromDate: ex.fromDate,
            toDate: ex.toDate,
            company: ex.company,
            jobTitle: ex.jobTitle,
            duties: ex.duties,
            sortOrder: idx,
          }))
        );
      }

      if (payload.references.length > 0) {
        await tx.insert(references).values(
          payload.references.map((r, idx) => ({
            candidateId,
            name: r.name,
            company: r.company,
            occupation: r.occupation,
            phone1: r.phone1,
            phone2: r.phone2,
            email: r.email,
            address: r.address,
            sortOrder: idx,
          }))
        );
      }

      return candidateId;
    });

    const record = await getCandidateById(createdId);
    if (!record) {
      throw new Error('Created candidate could not be reloaded.');
    }
    return record;
  } catch (error) {
    console.error('Failed to create candidate:', error);
    throw new Error('Failed to save candidate record.', { cause: error });
  }
}

export async function updateCandidateWithDetails(
  candidateId: number,
  payload: CvExtractionPayload
): Promise<CandidateRecord | null> {
  const iden = payload.identity;
  try {
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(candidates)
        .set({
          firstName: iden.firstName,
          lastName: iden.lastName,
          firstNameKh: iden.firstNameKh,
          lastNameKh: iden.lastNameKh,
          gender: iden.gender,
          title: iden.title,
          dateOfBirth: iden.dateOfBirth,
          maritalStatus: iden.maritalStatus,
          nationality: iden.nationality,
          phone: iden.phone,
          normalizedPhone: normalizePhone(iden.phone),
          email: iden.email,
          normalizedEmail: normalizeEmail(iden.email),
          currentAddress: iden.currentAddress,
          permanentAddress: iden.permanentAddress,
          updatedAt: new Date(),
        })
        .where(eq(candidates.id, candidateId))
        .returning({ id: candidates.id });

      if (!row) return null;

      await Promise.all([
        tx.delete(education).where(eq(education.candidateId, candidateId)),
        tx.delete(languages).where(eq(languages.candidateId, candidateId)),
        tx.delete(skills).where(eq(skills.candidateId, candidateId)),
        tx.delete(training).where(eq(training.candidateId, candidateId)),
        tx.delete(experience).where(eq(experience.candidateId, candidateId)),
        tx.delete(references).where(eq(references.candidateId, candidateId)),
      ]);

      if (payload.education.length > 0) {
        await tx.insert(education).values(
          payload.education.map((e, idx) => ({
            candidateId,
            type: e.type,
            school: e.school,
            major: e.major,
            result: e.result,
            startDate: e.startDate,
            endDate: e.endDate,
            sortOrder: idx,
          }))
        );
      }

      if (payload.languages.length > 0) {
        await tx.insert(languages).values(
          payload.languages.map((l, idx) => ({
            candidateId,
            language: l.language,
            speaking: l.speaking,
            listening: l.listening,
            reading: l.reading,
            writing: l.writing,
            sortOrder: idx,
          }))
        );
      }

      if (payload.skills.length > 0) {
        await tx.insert(skills).values(
          payload.skills.map((s, idx) => ({
            candidateId,
            name: s,
            sortOrder: idx,
          }))
        );
      }

      if (payload.training.length > 0) {
        await tx.insert(training).values(
          payload.training.map((t, idx) => ({
            candidateId,
            topic: t.topic,
            provider: t.provider,
            fromDate: t.fromDate,
            toDate: t.toDate,
            place: t.place,
            sortOrder: idx,
          }))
        );
      }

      if (payload.experience.length > 0) {
        await tx.insert(experience).values(
          payload.experience.map((ex, idx) => ({
            candidateId,
            fromDate: ex.fromDate,
            toDate: ex.toDate,
            company: ex.company,
            jobTitle: ex.jobTitle,
            duties: ex.duties,
            sortOrder: idx,
          }))
        );
      }

      if (payload.references.length > 0) {
        await tx.insert(references).values(
          payload.references.map((r, idx) => ({
            candidateId,
            name: r.name,
            company: r.company,
            occupation: r.occupation,
            phone1: r.phone1,
            phone2: r.phone2,
            email: r.email,
            address: r.address,
            sortOrder: idx,
          }))
        );
      }

      return row.id;
    });

    if (!updated) return null;
    return await getCandidateById(updated);
  } catch (error) {
    console.error('Failed to update candidate:', error);
    throw new Error('Failed to update candidate record.', { cause: error });
  }
}

export async function getCandidateFile(candidateId: number) {
  try {
    const rows = await db
      .select()
      .from(candidateFiles)
      .where(eq(candidateFiles.candidateId, candidateId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to load candidate file:', error);
    throw new Error('Failed to load original CV file.', { cause: error });
  }
}

export async function deleteCandidatePermanently(candidateId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(candidates)
      .where(eq(candidates.id, candidateId))
      .returning({ id: candidates.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete candidate:', error);
    throw new Error('Failed to permanently delete candidate.', { cause: error });
  }
}

async function hydrateCandidates(
  rows: (typeof candidates.$inferSelect)[]
): Promise<CandidateRecord[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [
    fileMetaRows,
    eduRows,
    langRows,
    skillRows,
    trainingRows,
    expRows,
    refRows,
    allBasicForDupes,
  ] = await Promise.all([
    db
      .select({
        candidateId: candidateFiles.candidateId,
        fileName: candidateFiles.fileName,
        mimeType: candidateFiles.mimeType,
        fileSize: candidateFiles.fileSize,
        docxHtml: candidateFiles.docxHtml,
      })
      .from(candidateFiles)
      .where(inArray(candidateFiles.candidateId, ids)),
    db
      .select()
      .from(education)
      .where(inArray(education.candidateId, ids))
      .orderBy(asc(education.sortOrder), asc(education.id)),
    db
      .select()
      .from(languages)
      .where(inArray(languages.candidateId, ids))
      .orderBy(asc(languages.sortOrder), asc(languages.id)),
    db
      .select()
      .from(skills)
      .where(inArray(skills.candidateId, ids))
      .orderBy(asc(skills.sortOrder), asc(skills.id)),
    db
      .select()
      .from(training)
      .where(inArray(training.candidateId, ids))
      .orderBy(asc(training.sortOrder), asc(training.id)),
    db
      .select()
      .from(experience)
      .where(inArray(experience.candidateId, ids))
      .orderBy(asc(experience.sortOrder), asc(experience.id)),
    db
      .select()
      .from(references)
      .where(inArray(references.candidateId, ids))
      .orderBy(asc(references.sortOrder), asc(references.id)),
    db
      .select({
        id: candidates.id,
        firstName: candidates.firstName,
        lastName: candidates.lastName,
        firstNameKh: candidates.firstNameKh,
        lastNameKh: candidates.lastNameKh,
        phone: candidates.phone,
        normalizedPhone: candidates.normalizedPhone,
        email: candidates.email,
        normalizedEmail: candidates.normalizedEmail,
      })
      .from(candidates),
  ]);

  const phoneIndex = new Map<string, typeof allBasicForDupes>();
  const emailIndex = new Map<string, typeof allBasicForDupes>();
  for (const c of allBasicForDupes) {
    if (c.normalizedPhone) {
      const list = phoneIndex.get(c.normalizedPhone) ?? [];
      list.push(c);
      phoneIndex.set(c.normalizedPhone, list);
    }
    if (c.normalizedEmail) {
      const list = emailIndex.get(c.normalizedEmail) ?? [];
      list.push(c);
      emailIndex.set(c.normalizedEmail, list);
    }
  }

  const fileMap = new Map(fileMetaRows.map((f) => [f.candidateId, f]));

  const groupByCandidate = <T extends { candidateId: number }>(items: T[]) => {
    const map = new Map<number, T[]>();
    for (const item of items) {
      const arr = map.get(item.candidateId) ?? [];
      arr.push(item);
      map.set(item.candidateId, arr);
    }
    return map;
  };

  const eduMap = groupByCandidate(eduRows);
  const langMap = groupByCandidate(langRows);
  const skillMap = groupByCandidate(skillRows);
  const trainMap = groupByCandidate(trainingRows);
  const expMap = groupByCandidate(expRows);
  const refMap = groupByCandidate(refRows);

  return rows.map((r) => {
    const dupeMap = new Map<number, DuplicateMatch>();
    if (r.normalizedPhone) {
      for (const peer of phoneIndex.get(r.normalizedPhone) ?? []) {
        if (peer.id === r.id) continue;
        const existing = dupeMap.get(peer.id);
        if (existing) {
          if (!existing.matchReasons.includes('phone')) existing.matchReasons.push('phone');
        } else {
          dupeMap.set(peer.id, {
            id: peer.id,
            firstName: peer.firstName,
            lastName: peer.lastName,
            firstNameKh: peer.firstNameKh,
            lastNameKh: peer.lastNameKh,
            phone: peer.phone,
            email: peer.email,
            matchReasons: ['phone'],
          });
        }
      }
    }
    if (r.normalizedEmail) {
      for (const peer of emailIndex.get(r.normalizedEmail) ?? []) {
        if (peer.id === r.id) continue;
        const existing = dupeMap.get(peer.id);
        if (existing) {
          if (!existing.matchReasons.includes('email')) existing.matchReasons.push('email');
        } else {
          dupeMap.set(peer.id, {
            id: peer.id,
            firstName: peer.firstName,
            lastName: peer.lastName,
            firstNameKh: peer.firstNameKh,
            lastNameKh: peer.lastNameKh,
            phone: peer.phone,
            email: peer.email,
            matchReasons: ['email'],
          });
        }
      }
    }

    const f = fileMap.get(r.id);

    return {
      id: r.id,
      createdByUid: r.createdByUid,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      file: f
        ? {
            fileName: f.fileName,
            mimeType: f.mimeType,
            fileSize: f.fileSize,
            hasDocxPreview: Boolean(f.docxHtml),
          }
        : null,
      duplicates: Array.from(dupeMap.values()),
      identity: {
        firstName: r.firstName,
        lastName: r.lastName,
        firstNameKh: r.firstNameKh,
        lastNameKh: r.lastNameKh,
        gender: r.gender,
        title: r.title,
        dateOfBirth: r.dateOfBirth,
        maritalStatus: r.maritalStatus,
        nationality: r.nationality,
        phone: r.phone,
        email: r.email,
        currentAddress: r.currentAddress,
        permanentAddress: r.permanentAddress,
      },
      education: (eduMap.get(r.id) ?? []).map((e) => ({
        type: e.type,
        school: e.school,
        major: e.major,
        result: e.result,
        startDate: e.startDate,
        endDate: e.endDate,
      })),
      languages: (langMap.get(r.id) ?? []).map((l) => ({
        language: l.language,
        speaking: l.speaking,
        listening: l.listening,
        reading: l.reading,
        writing: l.writing,
      })),
      skills: (skillMap.get(r.id) ?? []).map((s) => s.name),
      training: (trainMap.get(r.id) ?? []).map((t) => ({
        topic: t.topic,
        provider: t.provider,
        fromDate: t.fromDate,
        toDate: t.toDate,
        place: t.place,
      })),
      experience: (expMap.get(r.id) ?? []).map((ex) => ({
        fromDate: ex.fromDate,
        toDate: ex.toDate,
        company: ex.company,
        jobTitle: ex.jobTitle,
        duties: ex.duties,
      })),
      references: (refMap.get(r.id) ?? []).map((ref) => ({
        name: ref.name,
        company: ref.company,
        occupation: ref.occupation,
        phone1: ref.phone1,
        phone2: ref.phone2,
        email: ref.email,
        address: ref.address,
      })),
    };
  });
}

export async function getCandidateById(candidateId: number): Promise<CandidateRecord | null> {
  try {
    const rows = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, candidateId))
      .limit(1);
    if (rows.length === 0) return null;
    const hydrated = await hydrateCandidates(rows);
    return hydrated[0] ?? null;
  } catch (error) {
    console.error('Failed to get candidate by id:', error);
    throw new Error('Failed to load candidate details.', { cause: error });
  }
}

export async function getCandidatesByIds(ids: number[]): Promise<CandidateRecord[]> {
  if (ids.length === 0) return [];
  try {
    const rows = await db
      .select()
      .from(candidates)
      .where(inArray(candidates.id, ids))
      .orderBy(desc(candidates.updatedAt), desc(candidates.id));
    return await hydrateCandidates(rows);
  } catch (error) {
    console.error('Failed to fetch selected candidates:', error);
    throw new Error('Failed to fetch selected candidates.', { cause: error });
  }
}

function normalizeSearchText(val: string | null | undefined): string {
  return (val ?? '').normalize('NFC').trim().toLowerCase();
}

function matchesGenderFilter(candidateGender: string | null, filterGender: string): boolean {
  const f = filterGender.trim().toLowerCase();
  if (!f || f === 'all') return true;
  const g = (candidateGender ?? '').trim().toLowerCase();
  if (f === 'f' || f === 'female') {
    return g === 'f' || g === 'female' || g === 'ស្រី';
  }
  if (f === 'm' || f === 'male') {
    return g === 'm' || g === 'male' || g === 'ប្រុស';
  }
  return g.includes(f);
}

export async function listAndSearchCandidates(
  filters: SearchFilters = {}
): Promise<CandidateRecord[]> {
  try {
    const rows = await db
      .select()
      .from(candidates)
      .orderBy(desc(candidates.updatedAt), desc(candidates.id));

    const all = await hydrateCandidates(rows);

    const q = normalizeSearchText(filters.q);
    const name = normalizeSearchText(filters.name);
    const phone = normalizePhone(filters.phone) ?? normalizeSearchText(filters.phone);
    const skill = normalizeSearchText(filters.skill);
    const school = normalizeSearchText(filters.school);
    const company = normalizeSearchText(filters.company);
    const position = normalizeSearchText(filters.position);
    const gender = filters.gender?.trim() ?? '';

    return all.filter((c) => {
      const fullNameEn = normalizeSearchText(
        [c.identity.firstName, c.identity.lastName].filter(Boolean).join(' ')
      );
      const fullNameKh = normalizeSearchText(
        [c.identity.firstNameKh, c.identity.lastNameKh].filter(Boolean).join(' ')
      );
      const revNameKh = normalizeSearchText(
        [c.identity.lastNameKh, c.identity.firstNameKh].filter(Boolean).join(' ')
      );

      if (name) {
        const hitName =
          fullNameEn.includes(name) ||
          fullNameKh.includes(name) ||
          revNameKh.includes(name);
        if (!hitName) return false;
      }

      if (phone) {
        const candPhoneNorm = normalizePhone(c.identity.phone) ?? '';
        const candPhoneRaw = normalizeSearchText(c.identity.phone);
        if (!candPhoneNorm.includes(phone) && !candPhoneRaw.includes(phone)) {
          return false;
        }
      }

      if (skill) {
        const hitSkill = c.skills.some((s) => normalizeSearchText(s).includes(skill));
        if (!hitSkill) return false;
      }

      if (school) {
        const hitSchool = c.education.some(
          (e) =>
            normalizeSearchText(e.school).includes(school) ||
            normalizeSearchText(e.major).includes(school)
        );
        if (!hitSchool) return false;
      }

      if (company) {
        const hitCompany = c.experience.some((ex) =>
          normalizeSearchText(ex.company).includes(company)
        );
        if (!hitCompany) return false;
      }

      if (position) {
        const hitPosition =
          c.experience.some((ex) =>
            normalizeSearchText(ex.jobTitle).includes(position)
          ) || normalizeSearchText(c.identity.title).includes(position);
        if (!hitPosition) return false;
      }

      if (gender && !matchesGenderFilter(c.identity.gender, gender)) {
        return false;
      }

      if (q) {
        const haystack = [
          fullNameEn,
          fullNameKh,
          revNameKh,
          normalizeSearchText(c.identity.phone),
          normalizePhone(c.identity.phone) ?? '',
          normalizeSearchText(c.identity.email),
          normalizeSearchText(c.identity.title),
          normalizeSearchText(c.identity.currentAddress),
          ...c.skills.map(normalizeSearchText),
          ...c.education.flatMap((e) => [
            normalizeSearchText(e.school),
            normalizeSearchText(e.major),
            normalizeSearchText(e.type),
          ]),
          ...c.experience.flatMap((ex) => [
            normalizeSearchText(ex.company),
            normalizeSearchText(ex.jobTitle),
          ]),
          ...c.languages.map((l) => normalizeSearchText(l.language)),
        ].join(' ');

        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  } catch (error) {
    console.error('Failed to search candidates:', error);
    throw new Error('Failed to search candidates.', { cause: error });
  }
}
