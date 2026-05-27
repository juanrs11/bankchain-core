import { WhatsAppMessageParser } from '../../src/whatsapp/whatsapp-message.parser'

describe('WhatsAppMessageParser', () => {
  let parser: WhatsAppMessageParser

  beforeEach(() => {
    parser = new WhatsAppMessageParser()
  })

  // ─── REGISTER ────────────────────────────────────────────────────

  describe('REGISTER', () => {
    it('should parse "registrar Juan Pérez"', () => {
      const result = parser.parse('registrar Juan Pérez')
      expect(result.type).toBe('REGISTER')
      if (result.type === 'REGISTER') {
        expect(result.name).toBe('Juan Pérez')
      }
    })

    it('should parse with extra spaces', () => {
      const result = parser.parse('registrar   Alice   ')
      expect(result.type).toBe('REGISTER')
      if (result.type === 'REGISTER') {
        expect(result.name).toBe('Alice')
      }
    })

    it('should be case insensitive', () => {
      const result = parser.parse('REGISTRAR Bob')
      expect(result.type).toBe('REGISTER')
    })
  })

  // ─── BALANCE ─────────────────────────────────────────────────────

  describe('BALANCE', () => {
    it.each(['saldo', 'balance', 'mi saldo', 'SALDO'])(
      'should parse "%s" as BALANCE',
      (input) => {
        expect(parser.parse(input).type).toBe('BALANCE')
      },
    )
  })

  // ─── TRANSFER ────────────────────────────────────────────────────

  describe('TRANSFER', () => {
    it('should parse "enviar 50000 a +573001234567"', () => {
      const result = parser.parse('enviar 50000 a +573001234567')
      expect(result.type).toBe('TRANSFER')
      if (result.type === 'TRANSFER') {
        expect(result.amount).toBe(50000)
        expect(result.toPhone).toBe('+573001234567')
      }
    })

    it('should parse phone without +', () => {
      const result = parser.parse('enviar 10000 a 3001234567')
      expect(result.type).toBe('TRANSFER')
      if (result.type === 'TRANSFER') {
        expect(result.toPhone).toBe('3001234567')
      }
    })

    it('should be case insensitive', () => {
      const result = parser.parse('ENVIAR 20000 A +573009999999')
      expect(result.type).toBe('TRANSFER')
    })

    it('should return UNKNOWN if amount is missing', () => {
      const result = parser.parse('enviar a +573001234567')
      expect(result.type).toBe('UNKNOWN')
    })

    it('should return UNKNOWN if phone is missing', () => {
      const result = parser.parse('enviar 50000')
      expect(result.type).toBe('UNKNOWN')
    })
  })

  // ─── HELP ────────────────────────────────────────────────────────

  describe('HELP', () => {
    it.each(['ayuda', 'help', 'menu', 'menú', 'hola', 'inicio'])(
      'should parse "%s" as HELP',
      (input) => {
        expect(parser.parse(input).type).toBe('HELP')
      },
    )
  })

  // ─── UNKNOWN ─────────────────────────────────────────────────────

  describe('UNKNOWN', () => {
    it.each(['qué onda', 'transferir plata', '???', ''])(
      'should parse "%s" as UNKNOWN',
      (input) => {
        expect(parser.parse(input).type).toBe('UNKNOWN')
      },
    )
  })
})