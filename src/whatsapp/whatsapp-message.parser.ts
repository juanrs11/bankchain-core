export type ParsedCommand =
  | { type: 'REGISTER'; name: string }
  | { type: 'BALANCE' }
  | { type: 'TRANSFER'; toPhone: string; amount: number }
  | { type: 'HELP' }
  | { type: 'UNKNOWN' }
  | { type: 'HISTORY' }

export class WhatsAppMessageParser {
  parse(body: string): ParsedCommand {
    const text = body.trim().toLowerCase()

    // REGISTRO: "registrar Juan Pérez"
    const registerMatch = body.trim().match(/^registrar\s+(.+)$/i)
    if (registerMatch) {
      return { type: 'REGISTER', name: registerMatch[1].trim() }
    }

    // SALDO: "saldo"
    if (text === 'saldo' || text === 'balance' || text === 'mi saldo') {
      return { type: 'BALANCE' }
    }

    // TRANSFERENCIA: "enviar 50000 a +573001234567"
    const transferMatch = body.trim().match(
      /^enviar\s+(\d+)\s+a\s+(\+?\d{7,15})$/i,
    )
    if (transferMatch) {
      const rawAmount = transferMatch[1]
        .replace(/\./g, '')   // eliminar puntos de miles
        .replace(/,/g, '')    // eliminar comas
      const amount = parseInt(rawAmount, 10)
      const toPhone = transferMatch[2]
      if (amount > 0) {
        return { type: 'TRANSFER', toPhone, amount }
      }
    }

    // AYUDA: "ayuda" o "help" o "menu"
    if (['ayuda', 'help', 'menu', 'menú', 'hola', 'inicio'].includes(text)) {
      return { type: 'HELP' }
    }

    if (['historial', 'movimientos', 'transacciones'].includes(text)) {
      return { type: 'HISTORY' }
    }

    return { type: 'UNKNOWN' }
  }
}