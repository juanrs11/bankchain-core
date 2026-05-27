import { Injectable, Logger } from '@nestjs/common'

@Injectable()
export class WhatsAppApiService {
  private readonly logger = new Logger(WhatsAppApiService.name)
  private readonly apiUrl = `https://graph.facebook.com/v19.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`
  private readonly token = process.env.WHATSAPP_TOKEN

  async sendMessage(to: string, body: string): Promise<void> {
    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { body },
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        this.logger.error(`WhatsApp API error [${to}]:`, JSON.stringify(error))
      }
    } catch (err: any) {
      this.logger.error(`Error enviando mensaje a ${to}:`, err.message)
    }
  }
}