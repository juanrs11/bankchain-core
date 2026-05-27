import { Injectable, Logger } from '@nestjs/common'
import { UsersService } from '../users/users.service'
import { TransfersService } from '../transfers/transfers/transfers.service'
import { WhatsAppMessageParser } from './whatsapp-message.parser'
import { WhatsAppApiService } from './whatsapp-api.service'

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name)
  private readonly parser = new WhatsAppMessageParser()

  constructor(
    private readonly usersService: UsersService,
    private readonly transfersService: TransfersService,
    private readonly whatsappApi: WhatsAppApiService,
  ) {}

  async handleMessage(from: string, body: string) {
    const command = this.parser.parse(body)
    this.logger.log(`[${from}] comando: ${command.type}`)

    let response: string

    switch (command.type) {
      case 'REGISTER':
        response = await this.handleRegister(from, command.name)
        break
      case 'BALANCE':
        response = await this.handleBalance(from)
        break
      case 'TRANSFER':
        response = await this.handleTransfer(from, command.toPhone, command.amount)
        break
      case 'HELP':
        response = this.helpMessage()
        break
      case 'HISTORY':
        response = await this.handleHistory(from)
        break
      default:
        response = this.unknownMessage()
    }

    await this.whatsappApi.sendMessage(from, response)
  }

  // ─── Handlers ────────────────────────────────────────────────────

  private async handleHistory(phone: string): Promise<string> {
    const user = await this.usersService.findByPhone(phone)
    if (!user) return this.notRegisteredMessage()

    const result = await this.usersService.getAccountHistory(phone)
    if (!result || result.entries.length === 0) {
      return `📭 Aún no tienes movimientos registrados.`
    }

    const { account, entries } = result

    const lines = entries.map((entry) => {
      const tx = entry.transaction
      const isDebit = entry.type === 'DEBIT'
      const sign = isDebit ? '📤 -' : '📥 +'
      const amount = `$${entry.amount.toLocaleString('es-CO')} COP`

      const counterpart = isDebit
        ? tx.receiverAccount?.user?.name ?? 'Desconocido'
        : tx.senderAccount?.user?.name ?? 'Desconocido'

      const action = isDebit ? `→ ${counterpart}` : `← ${counterpart}`

      const txHash = tx.blockchainTransfer?.txHash
      const hashLine = txHash ? `\n   🔑 \`${txHash.slice(0, 8)}...\`` : ''

      const date = new Date(entry.createdAt).toLocaleDateString('es-CO', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })

      return `${sign}${amount} ${action}\n   📅 ${date}${hashLine}`
    })

    return (
      `📋 *Últimos movimientos*\n` +
      `Balance disponible: $${account.availableBalance.toLocaleString('es-CO')} COP\n\n` +
      lines.join('\n\n')
    )
  }

  private async handleRegister(phone: string, name: string): Promise<string> {
    try {
      const existing = await this.usersService.findByPhone(phone)
      if (existing) {
        return `Ya tienes una cuenta registrada como *${existing.name}*. Escribe *saldo* para consultar tu balance.`
      }

      const result = await this.usersService.registerFromWhatsApp(phone, name)

      return (
        `✅ *Cuenta creada exitosamente*\n\n` +
        `👤 Nombre: ${result.user.name}\n` +
        `💰 Balance inicial: $${result.account.balance.toLocaleString('es-CO')} COP\n` +
        `🔗 Wallet: \`${result.user.publicKey}\`\n\n` +
        `Tu cuenta está respaldada en la red Solana.\n` +
        `Escribe *ayuda* para ver los comandos disponibles.`
      )
    } catch (err: any) {
      this.logger.error(`Error en registro [${phone}]:`, err.message)
      return `❌ No pudimos crear tu cuenta en este momento. Intenta de nuevo más tarde.`
    }
  }

  private async handleBalance(phone: string): Promise<string> {
    const user = await this.usersService.findByPhone(phone)

    if (!user) {
      return this.notRegisteredMessage()
    }

    const account = user.accounts[0]
    if (!account) {
      return `⚠️ No encontramos una cuenta asociada a tu número.`
    }

    const reserved = account.balance - account.availableBalance

    let message =
      `💰 *Tu balance*\n\n` +
      `Disponible: $${account.availableBalance.toLocaleString('es-CO')} COP\n` +
      `Total: $${account.balance.toLocaleString('es-CO')} COP`

    if (reserved > 0) {
      message += `\nReservado: $${reserved.toLocaleString('es-CO')} COP`
    }

    return message
  }

  private async handleTransfer(
    fromPhone: string,
    toPhone: string,
    amount: number,
  ): Promise<string> {
    // Validar que el sender esté registrado
    const sender = await this.usersService.findByPhone(fromPhone)
    if (!sender) return this.notRegisteredMessage()

    // Validar que el destinatario esté registrado
    const receiver = await this.usersService.findByPhone(toPhone)
    if (!receiver) {
      return `❌ El número *${toPhone}* no está registrado en Bankchain.`
    }

    // Validar que no se transfiera a sí mismo
    if (sender.id === receiver.id) {
      return `❌ No puedes transferirte fondos a ti mismo.`
    }

    const senderAccount = sender.accounts[0]
    const receiverAccount = receiver.accounts[0]

    if (!senderAccount || !receiverAccount) {
      return `❌ Error al encontrar las cuentas. Contacta soporte.`
    }

    try {
      const { transaction} = await this.transfersService.transfer(
        senderAccount.id,
        receiverAccount.id,
        amount,
      )

      return (
        `✅ *Transferencia iniciada*\n\n` +
        `📤 Para: ${receiver.name} (${toPhone})\n` +
        `💵 Monto: $${amount.toLocaleString('es-CO')} COP\n` +
        `🔄 Estado: Pendiente de confirmación en Solana\n` +
        `🆔 TX: \`${transaction.id}\`\n\n` +
        `Te notificaremos cuando sea confirmada on-chain.`
      )
    } catch (err: any) {
      this.logger.error(`Error en transferencia [${fromPhone} → ${toPhone}]:`, err.message)

      // Distinguir errores de negocio vs errores inesperados
      const knownErrors: Record<string, string> = {
        'Insufficient funds': `❌ Fondos insuficientes. Tu balance disponible es menor a $${amount.toLocaleString('es-CO')} COP.`,
        'Currency mismatch': `❌ Error de moneda entre cuentas.`,
        'Amount must be greater than zero': `❌ El monto debe ser mayor a cero.`,
      }

      const friendlyMessage = Object.entries(knownErrors).find(([key]) =>
        err.message?.includes(key),
      )?.[1]

      return friendlyMessage ?? `❌ No pudimos procesar la transferencia. Intenta de nuevo.`
    }
  }

  // ─── Mensajes estáticos ───────────────────────────────────────────

  private helpMessage(): string {
    return (
      `🏦 *Bankchain — Comandos disponibles*\n\n` +
      `📝 *Registrarse*\n` +
      `→ \`registrar Tu Nombre\`\n\n` +
      `💰 *Consultar saldo*\n` +
      `→ \`saldo\`\n\n` +
      `📤 *Transferir dinero*\n` +
      `→ \`enviar 50000 a +573001234567\`\n\n` +
      `📋 *Ver movimientos*\n` +        // ← agregar
      `→ \`historial\`\n\n` +           // ← agregar
      `El monto siempre en pesos colombianos (COP).\n` +
      `Cada transferencia queda registrada en la red Solana.`
    )
  }

  private notRegisteredMessage(): string {
    return (
      `👋 No encontramos tu número registrado en Bankchain.\n\n` +
      `Para crear tu cuenta escribe:\n` +
      `→ \`registrar Tu Nombre\``
    )
  }

  private unknownMessage(): string {
    return `🤔 No entendí ese comando. Escribe *ayuda* para ver las opciones disponibles.`
  }
}