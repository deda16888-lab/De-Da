import { relations } from 'drizzle-orm';
import { boolean, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('hr'),
  authorized: boolean('authorized').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const authorizedEmails = pgTable('authorized_emails', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  role: text('role').notNull().default('hr'),
  addedByUid: text('added_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const candidates = pgTable('candidates', {
  id: serial('id').primaryKey(),
  firstName: text('first_name'),
  lastName: text('last_name'),
  firstNameKh: text('first_name_kh'),
  lastNameKh: text('last_name_kh'),
  gender: text('gender'),
  title: text('title'),
  dateOfBirth: text('date_of_birth'),
  maritalStatus: text('marital_status'),
  nationality: text('nationality'),
  phone: text('phone'),
  normalizedPhone: text('normalized_phone'),
  email: text('email'),
  normalizedEmail: text('normalized_email'),
  currentAddress: text('current_address'),
  permanentAddress: text('permanent_address'),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const candidateFiles = pgTable('candidate_files', {
  id: serial('id').primaryKey(),
  candidateId: integer('candidate_id')
    .notNull()
    .unique()
    .references(() => candidates.id, { onDelete: 'cascade' }),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  fileData: text('file_data').notNull(),
  docxHtml: text('docx_html'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const education = pgTable('education', {
  id: serial('id').primaryKey(),
  candidateId: integer('candidate_id')
    .notNull()
    .references(() => candidates.id, { onDelete: 'cascade' }),
  type: text('type'),
  school: text('school'),
  major: text('major'),
  result: text('result'),
  startDate: text('start_date'),
  endDate: text('end_date'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const languages = pgTable('languages', {
  id: serial('id').primaryKey(),
  candidateId: integer('candidate_id')
    .notNull()
    .references(() => candidates.id, { onDelete: 'cascade' }),
  language: text('language'),
  speaking: text('speaking'),
  listening: text('listening'),
  reading: text('reading'),
  writing: text('writing'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const skills = pgTable('skills', {
  id: serial('id').primaryKey(),
  candidateId: integer('candidate_id')
    .notNull()
    .references(() => candidates.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const training = pgTable('training', {
  id: serial('id').primaryKey(),
  candidateId: integer('candidate_id')
    .notNull()
    .references(() => candidates.id, { onDelete: 'cascade' }),
  topic: text('topic'),
  provider: text('provider'),
  fromDate: text('from_date'),
  toDate: text('to_date'),
  place: text('place'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const experience = pgTable('experience', {
  id: serial('id').primaryKey(),
  candidateId: integer('candidate_id')
    .notNull()
    .references(() => candidates.id, { onDelete: 'cascade' }),
  fromDate: text('from_date'),
  toDate: text('to_date'),
  company: text('company'),
  jobTitle: text('job_title'),
  duties: text('duties'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const references = pgTable('references', {
  id: serial('id').primaryKey(),
  candidateId: integer('candidate_id')
    .notNull()
    .references(() => candidates.id, { onDelete: 'cascade' }),
  name: text('name'),
  company: text('company'),
  occupation: text('occupation'),
  phone1: text('phone1'),
  phone2: text('phone2'),
  email: text('email'),
  address: text('address'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const candidatesRelations = relations(candidates, ({ one, many }) => ({
  file: one(candidateFiles, {
    fields: [candidates.id],
    references: [candidateFiles.candidateId],
  }),
  education: many(education),
  languages: many(languages),
  skills: many(skills),
  training: many(training),
  experience: many(experience),
  references: many(references),
}));

export const candidateFilesRelations = relations(candidateFiles, ({ one }) => ({
  candidate: one(candidates, {
    fields: [candidateFiles.candidateId],
    references: [candidates.id],
  }),
}));

export const educationRelations = relations(education, ({ one }) => ({
  candidate: one(candidates, {
    fields: [education.candidateId],
    references: [candidates.id],
  }),
}));

export const languagesRelations = relations(languages, ({ one }) => ({
  candidate: one(candidates, {
    fields: [languages.candidateId],
    references: [candidates.id],
  }),
}));

export const skillsRelations = relations(skills, ({ one }) => ({
  candidate: one(candidates, {
    fields: [skills.candidateId],
    references: [candidates.id],
  }),
}));

export const trainingRelations = relations(training, ({ one }) => ({
  candidate: one(candidates, {
    fields: [training.candidateId],
    references: [candidates.id],
  }),
}));

export const experienceRelations = relations(experience, ({ one }) => ({
  candidate: one(candidates, {
    fields: [experience.candidateId],
    references: [candidates.id],
  }),
}));

export const referencesRelations = relations(references, ({ one }) => ({
  candidate: one(candidates, {
    fields: [references.candidateId],
    references: [candidates.id],
  }),
}));
