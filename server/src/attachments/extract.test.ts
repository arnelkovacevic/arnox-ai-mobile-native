import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AttachmentError, extractPdf, normalizeText, parseCsv } from './extract.js';

const FIX = join(import.meta.dirname, 'test-fixtures');

test('PDF sa tekstom: 10 stranica, tekst po stranici', async () => {
  const pdf = await extractPdf(new Uint8Array(readFileSync(join(FIX, 'doc10.pdf'))));
  assert.equal(pdf.pages.length, 10);
  assert.match(pdf.pages[2], /Stranica 3\. Planina Bjelasnica/);
  assert.match(pdf.pages[9], /Zakljucak/);
});

test('skenirani PDF (bez teksta) se odbija sa kodom no_text', async () => {
  await assert.rejects(
    extractPdf(new Uint8Array(readFileSync(join(FIX, 'scan.pdf')))),
    (e: unknown) => e instanceof AttachmentError && e.code === 'no_text' && e.status === 422
  );
});

test('neispravan PDF: pdf_invalid', async () => {
  await assert.rejects(extractPdf(new Uint8Array([1, 2, 3, 4])), (e: unknown) => e instanceof AttachmentError && e.code === 'pdf_invalid');
});

test('CSV sa zaglavljem: zaglavlje se prepoznaje, podaci počinju od reda 2', () => {
  const csv = parseCsv(Buffer.from('ime,grad,iznos\nAna,Sarajevo,10\nBojan,Mostar,20\n'));
  assert.deepEqual(csv.header, ['ime', 'grad', 'iznos']);
  assert.equal(csv.rows.length, 2);
  assert.equal(csv.firstLine, 2);
});

test('CSV bez zaglavlja (sve brojevi): nema zaglavlja, red 1 je prvi podatak', () => {
  const csv = parseCsv(Buffer.from('1,2,3\n4,5,6\n'));
  assert.equal(csv.header, null);
  assert.equal(csv.rows.length, 2);
  assert.equal(csv.firstLine, 1);
});

test('CSV sa BOM-om i praznim redovima', () => {
  const csv = parseCsv(Buffer.from('﻿ime,grad\n\nAna,Sarajevo\n'));
  assert.deepEqual(csv.header, ['ime', 'grad']);
  assert.equal(csv.rows.length, 1);
});

test('normalizeText svodi razmake', () => {
  assert.equal(normalizeText('  a \n\t b  '), 'a b');
});
