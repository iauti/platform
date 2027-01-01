import { beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
let owner: string;
let stranger: string;
let project: string;

const upload = (user: string, name: string, bucket = 'appops-images') =>
  as(db, user, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ($1, $2)`, [bucket, name]));

beforeAll(async () => {
  db = await migratedDb();
  owner = await addUser(db, 'owner@example.com');
  stranger = await addUser(db, 'stranger@example.com');
  project = (await createApp(db, owner, 'images-app')).id;
});

describe('update screen images', () => {
  it('is a public bucket of small PNG, JPEG and WebP files', async () => {
    const { rows } = await db.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'appops-images'`);
    expect(rows[0]).toEqual({ public: true, file_size_limit: 2097152, allowed_mime_types: ['image/png', 'image/jpeg', 'image/webp'] });
  });

  it('lets a member upload into the project folder', async () => {
    expect(await failure(() => upload(owner, `${project}/a1b2.png`))).toBeNull();
  });

  it('refuses other folders, other users and the private attachments bucket', async () => {
    expect(await failure(() => upload(stranger, `${project}/x.png`))).not.toBeNull();
    expect(await failure(() => upload(owner, `00000000-0000-0000-0000-000000000000/x.png`))).not.toBeNull();
    expect(await failure(() => upload(owner, `${project}/x.png`, 'appops-attachments'))).not.toBeNull();
  });
});
