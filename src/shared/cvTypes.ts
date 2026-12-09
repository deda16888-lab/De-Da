import { z } from 'zod';

const nullableString = z
  .union([z.string(), z.number(), z.null()])
  .transform((val) => {
    if (val === null) return null;
    const str = String(val).trim();
    return str.length > 0 ? str : null;
  });

export const IdentitySchema = z.object({
  firstName: nullableString.optional().default(null),
  lastName: nullableString.optional().default(null),
  firstNameKh: nullableString.optional().default(null),
  lastNameKh: nullableString.optional().default(null),
  gender: nullableString.optional().default(null),
  title: nullableString.optional().default(null),
  dateOfBirth: nullableString.optional().default(null),
  maritalStatus: nullableString.optional().default(null),
  nationality: nullableString.optional().default(null),
  phone: nullableString.optional().default(null),
  email: nullableString.optional().default(null),
  currentAddress: nullableString.optional().default(null),
  permanentAddress: nullableString.optional().default(null),
});

export const EducationSchema = z.object({
  type: nullableString.optional().default(null),
  school: nullableString.optional().default(null),
  major: nullableString.optional().default(null),
  result: nullableString.optional().default(null),
  startDate: nullableString.optional().default(null),
  endDate: nullableString.optional().default(null),
});

export const LanguageSchema = z.object({
  language: nullableString.optional().default(null),
  speaking: nullableString.optional().default(null),
  listening: nullableString.optional().default(null),
  reading: nullableString.optional().default(null),
  writing: nullableString.optional().default(null),
});

export const TrainingSchema = z.object({
  topic: nullableString.optional().default(null),
  provider: nullableString.optional().default(null),
  fromDate: nullableString.optional().default(null),
  toDate: nullableString.optional().default(null),
  place: nullableString.optional().default(null),
});

export const ExperienceSchema = z.object({
  fromDate: nullableString.optional().default(null),
  toDate: nullableString.optional().default(null),
  company: nullableString.optional().default(null),
  jobTitle: nullableString.optional().default(null),
  duties: nullableString.optional().default(null),
});

export const ReferenceSchema = z.object({
  name: nullableString.optional().default(null),
  company: nullableString.optional().default(null),
  occupation: nullableString.optional().default(null),
  phone1: nullableString.optional().default(null),
  phone2: nullableString.optional().default(null),
  email: nullableString.optional().default(null),
  address: nullableString.optional().default(null),
});

export const CvExtractionSchema = z.object({
  identity: IdentitySchema,
  education: z.array(EducationSchema),
  languages: z.array(LanguageSchema),
  skills: z.array(
    z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1))
  ),
  training: z.array(TrainingSchema),
  experience: z.array(ExperienceSchema),
  references: z.array(ReferenceSchema),
});

export type IdentityData = z.infer<typeof IdentitySchema>;
export type EducationRecord = z.infer<typeof EducationSchema>;
export type LanguageRecord = z.infer<typeof LanguageSchema>;
export type TrainingRecord = z.infer<typeof TrainingSchema>;
export type ExperienceRecord = z.infer<typeof ExperienceSchema>;
export type ReferenceRecord = z.infer<typeof ReferenceSchema>;
export type CvExtractionPayload = z.infer<typeof CvExtractionSchema>;

export interface DuplicateMatch {
  id: number;
  firstName: string | null;
  lastName: string | null;
  firstNameKh: string | null;
  lastNameKh: string | null;
  phone: string | null;
  email: string | null;
  matchReasons: ('phone' | 'email')[];
}

export interface CandidateFileMeta {
  fileName: string;
  mimeType: string;
  fileSize: number;
  hasDocxPreview: boolean;
}

export interface CandidateRecord extends CvExtractionPayload {
  id: number;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  file: CandidateFileMeta | null;
  duplicates: DuplicateMatch[];
}

export interface TeamUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: 'admin' | 'hr';
  authorized: boolean;
  createdAt: string;
}

export interface AuthorizedEmailEntry {
  id: number;
  email: string;
  role: 'admin' | 'hr';
  addedByUid: string | null;
  createdAt: string;
}

export function createEmptyCvPayload(): CvExtractionPayload {
  return {
    identity: {
      firstName: null,
      lastName: null,
      firstNameKh: null,
      lastNameKh: null,
      gender: null,
      title: null,
      dateOfBirth: null,
      maritalStatus: null,
      nationality: null,
      phone: null,
      email: null,
      currentAddress: null,
      permanentAddress: null,
    },
    education: [],
    languages: [],
    skills: [],
    training: [],
    experience: [],
    references: [],
  };
}
