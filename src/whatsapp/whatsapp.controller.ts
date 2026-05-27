import { Controller, Get, Post, Body, Query, Res, HttpCode } from '@nestjs/common'
import { Response } from 'express'
import { WhatsAppService } from './whatsapp.service'
import { WhatsAppWebhookPayload } from './whatsapp.types'

@Controller('webhook')
export class WhatsAppController {
  constructor(private readonly whatsappService: WhatsAppService) {}

  /**
   * Verificación del webhook — Meta llama este endpoint al configurar
   */
  @Get()
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ) {
    if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
      return res.status(200).send(challenge)
    }
    return res.status(403).send('Forbidden')
  }

  /**
   * Recepción de mensajes — Meta envía los mensajes aquí
   */
  @Post()
  @HttpCode(200)
  async receive(@Body() payload: WhatsAppWebhookPayload) {
    // Siempre responder 200 a Meta inmediatamente
    // El procesamiento es async — Meta reintenta si no recibe 200
    const messages = payload?.entry?.[0]?.changes?.[0]?.value?.messages

    if (!messages || messages.length === 0) return { status: 'ok' }

    const message = messages[0]

    // Solo procesar mensajes de texto
    if (message.type !== 'text') return { status: 'ok' }

    // Procesar de forma async sin bloquear la respuesta a Meta
    this.whatsappService
      .handleMessage(message.from, message.text.body)
      .catch(() => {}) // errores ya se loguean dentro del servicio

    return { status: 'ok' }
  }
}