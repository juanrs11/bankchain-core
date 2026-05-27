export interface WhatsAppMessage {
  from: string        // número del remitente en formato E.164
  body: string        // texto del mensaje
  messageId: string
}

export interface WhatsAppWebhookPayload {
  object: string
  entry: Array<{
    changes: Array<{
      value: {
        messages?: Array<{
          from: string
          id: string
          text: { body: string }
          type: string
        }>
      }
    }>
  }>
}