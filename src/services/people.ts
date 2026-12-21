import { supabase } from '../lib/supabaseClient';
import type { Contact, PersonType } from '../types/contact';

export interface PersonInput {
  name: string;
  email: string;
  type: PersonType;
  designation: string;
  address: string;
}

const PEOPLE_SCHEMA = 'signapp';
const PEOPLE_TABLE = 'signapp_people';

function peopleTable() {
  return supabase.schema(PEOPLE_SCHEMA).from(PEOPLE_TABLE);
}

/** Map DB `person_type` text -> app `PersonType`. */
function fromDbPersonType(raw: unknown): PersonType {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'client') return 'client';
  if (val === 'other') return 'other';
  if (val === 'vendor') return 'vendor';
  return 'employee';
}

/** Map app `PersonType` -> DB `person_type` matching signapp_people_type_check. */
function toDbPersonType(type: PersonType): 'Employee' | 'Client' | 'Other' {
  if (type === 'client') return 'Client';
  if (type === 'other' || type === 'vendor') return 'Other';
  return 'Employee';
}

function rowToContact(row: any): Contact {
  return {
    id: String(row.id),
    name: row.full_name ?? '',
    email: row.email ?? '',
    type: fromDbPersonType(row.person_type),
    designation: row.designation_entity ?? '',
    address: row.address ?? '',
  };
}

export async function listPeople(): Promise<Contact[]> {
  const { data, error } = await peopleTable()
    .select('*')
    .order('full_name', { ascending: true });

  if (error) {
    console.error('Supabase signapp_people error:', error);
    throw error;
  }

  return (data ?? []).map((row: any) => rowToContact(row));
}

export async function getPerson(id: string): Promise<Contact | null> {
  const { data, error } = await peopleTable()
    .select('*')
    .eq('id', Number(id))
    .single();

  if (error) {
    console.error('Supabase getPerson error:', error);
    throw error;
  }

  if (!data) return null;

  return rowToContact(data);
}

export async function savePerson(
  id: string | null,
  input: PersonInput,
): Promise<Contact> {
  const payload = {
    full_name: input.name,
    email: input.email,
    person_type: toDbPersonType(input.type),
    designation_entity: input.designation || null,
    address: input.address || null,
  };

  if (id) {
    const { data, error } = await peopleTable()
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', Number(id))
      .select()
      .single();

    if (error) {
      console.error('Supabase update person error:', error);
      throw error;
    }

    return rowToContact(data);
  }

  const { data, error } = await peopleTable()
    .insert(payload)
    .select()
    .single();

  if (error) {
    console.error('Supabase create person error:', error);
    throw error;
  }

  return rowToContact(data);
}

export async function deletePerson(id: string): Promise<void> {
  const { error } = await peopleTable().delete().eq('id', Number(id));

  if (error) {
    console.error('Supabase delete person error:', error);
    throw error;
  }
}
