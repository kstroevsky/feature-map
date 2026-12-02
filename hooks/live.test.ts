import { expect, test } from 'claude-code/testing'
import { listingFrom, savedFrom, docsFrom, FormatError } from './live'

const H = 'ab'.repeat(32)

test('a listing is read from the typed record, limited to the design root', async () => {
  const r = { result: { file_list: { url: 'u', ver: '17-ab', files: [
    { path: 'project/B1.dc.html', content_type: 'text/html', size_bytes: 10, sha256: H },
    { path: 'index.html', content_type: 'text/html', size_bytes: 10, sha256: H }
  ] } }, text: 'ignored' }
  expect(listingFrom(r, 'project/')).toEqual({ version: '17-ab', files: { 'project/B1.dc.html': H }, via: 'record' })
})

test('without a record, the text answer still reads', async () => {
  const text = 'Files of x (version 17-ab)\n- "project/B1.dc.html" text/html 10 bytes sha256 ABCDEF0123456789\n'
  expect(listingFrom({ text }, 'project/')).toEqual({ version: '17-ab', files: { 'project/B1.dc.html': 'abcdef0123456789' }, via: 'text' })
})

test('an answer it cannot read for certain stops the check instead of looking like a change', async () => {
  expect(() => listingFrom({ text: 'Something new\n* B1.dc.html, 10 B' }, 'project/')).toThrow(FormatError)
  expect(() => listingFrom({ result: { file_list: { ver: '1', files: [] } } }, 'project/')).toThrow(FormatError)
  expect(() => listingFrom({ result: { file_list: { ver: '1', files: [{ path: 'project/a', sha256: 'base64==' }] } } }, 'project/')).toThrow(FormatError)
})

test('a read gives where the file was saved, and the database list gives its documents', async () => {
  expect(savedFrom({ result: { file_read: { saved_to: '/tmp/x/B1.dc.html', sha256: H } } }, '/fallback')).toEqual({ path: '/tmp/x/B1.dc.html', sha: H })
  expect(savedFrom({ text: 'saved' }, '/fallback')).toEqual({ path: '/fallback', sha: '' })
  expect(docsFrom({ result: { db_read: { op: 'list', collection: 'pmHeal', docs: [{ id: 'k1', data: { accepted: true } }] } } })).toEqual({ k1: { accepted: true } })
  expect(docsFrom({ text: '{"id":"k2","data":{"accepted":false}}\nnot json' })).toEqual({ k2: { accepted: false } })
})
