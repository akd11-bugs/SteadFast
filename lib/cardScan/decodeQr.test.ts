import { describe, expect, it } from 'vitest'
import { parseVCard } from './decodeQr'

describe('parseVCard', () => {
  it('reads the common fields, with parameters and CRLF line ends', () => {
    const v = 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Priya Shah\r\nORG:Acme Pvt Ltd;Sales\r\nEMAIL;TYPE=work:priya@acme.in\r\nTEL;TYPE=cell:+91 98765 43210\r\nURL:https://acme.in\r\nEND:VCARD'
    expect(parseVCard(v)).toEqual({
      name: 'Priya Shah', company: 'Acme Pvt Ltd', email: 'priya@acme.in', phone: '+91 98765 43210', url: 'https://acme.in',
    })
  })

  it('builds "Given Family" from N when FN is missing, and reads iPhone item1. groups', () => {
    const v = 'BEGIN:VCARD\nN:Shah;Priya;;;\nitem1.EMAIL:priya@acme.in\nitem2.URL:https://acme.in\nEND:VCARD'
    expect(parseVCard(v)).toMatchObject({ name: 'Priya Shah', email: 'priya@acme.in', url: 'https://acme.in' })
  })

  it('drops a non-http URL, since anyone can print a QR code', () => {
    expect(parseVCard('BEGIN:VCARD\nURL:javascript:alert(1)\nEND:VCARD')?.url).toBeUndefined()
  })
})
