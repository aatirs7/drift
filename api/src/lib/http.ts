import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function badRequest(error: unknown) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: 'Invalid request body', issues: error.issues },
      { status: 400 }
    );
  }
  return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
}

export function notFound(what: string) {
  return NextResponse.json({ error: `${what} not found` }, { status: 404 });
}

export function serverError(error: unknown) {
  console.error('[drift-api]', error);
  return NextResponse.json({ error: 'Internal error' }, { status: 500 });
}
