import { Connection, PublicKey, Keypair, Transaction } from '@solana/web3.js'
import { getOrCreateAssociatedTokenAccount, mintTo, transferChecked, getAssociatedTokenAddress, createAssociatedTokenAccountInstruction } from '@solana/spl-token'
import * as fs from 'fs'
import * as path from 'path'
import { BlockchainAdapter, TransactionCheckResult } from '../blockchain.interface'


export class SolanaAdapter implements BlockchainAdapter {
  private connection: Connection
  private payer: Keypair       // wallet del banco — paga fees y es mint authority
  private copMint: PublicKey

  constructor() {
    if (!process.env.SOLANA_RPC) {
      throw new Error('SOLANA_RPC env var is required')
    }
    if (!process.env.COP_TOKEN_MINT) {
      throw new Error('COP_TOKEN_MINT env var is required')
    }

    this.connection = new Connection(process.env.SOLANA_RPC, 'confirmed')

    const keyPath = path.resolve(process.cwd(), 'keys', 'bank-dev.json')
    if (!fs.existsSync(keyPath)) {
      throw new Error(`Bank wallet not found at ${keyPath}`)
    }

    const secret = JSON.parse(fs.readFileSync(keyPath, 'utf8'))
    this.payer = Keypair.fromSecretKey(Uint8Array.from(secret))
    this.copMint = new PublicKey(process.env.COP_TOKEN_MINT)
  }

  private async ensureAta(owner: PublicKey) {
    const ata = await getAssociatedTokenAddress(this.copMint, owner)

    const info = await this.connection.getAccountInfo(ata)

    if (!info) {
      const tx = new Transaction().add(
        createAssociatedTokenAccountInstruction(
          this.payer.publicKey,
          ata,
          owner,
          this.copMint
        )
      )

      const sig = await this.connection.sendTransaction(tx, [this.payer])

      // 🔥 esperar confirmación real
      await this.connection.confirmTransaction(sig, 'finalized')
    }

    return ata
  }

  /**
   * Emite tokens nuevos al ATA del usuario.
   * Se llama al crear una cuenta bancaria para fondearla con el balance inicial.
   * El banco es mint authority — puede emitir tokens libremente en devnet.
   */
  async mintToUser(toPublicKey: string, amount: number) {
    try {
      const toOwner = new PublicKey(toPublicKey)
      const toAta = await this.ensureAta(toOwner)

      const decimals = 2
      const amountWithDecimals = amount * 10 ** decimals

      const signature = await mintTo(
        this.connection,
        this.payer,        // fee payer
        this.copMint,      // mint
        toAta,             // destination ATA
        this.payer,        // mint authority = banco
        amountWithDecimals,
      )

      return { success: true, txHash: signature }
    } catch (err: any) {
      console.error("🔥 FULL ERROR:", err)
      console.error("🔥 STRING:", err?.toString?.())

      return {
        success: false,
        error: err?.message || err?.toString?.() || JSON.stringify(err),
      }
    }
  }

  /**
   * Transfiere tokens entre ATAs de usuarios reales.
   * El banco firma como owner del ATA origen usando la privateKey
   * del usuario que custodia. On-chain queda: Alice ATA → Bob ATA.
   */
  async transfer(
  fromPublicKey: string,
  toPublicKey: string,
  amount: number,
  fromPrivateKey: string,
) {
  try {
    const fromOwner = new PublicKey(fromPublicKey)
    const toOwner = new PublicKey(toPublicKey)

    // Reconstruir keypair del usuario desde la privateKey custodiada
    const fromKeypair = Keypair.fromSecretKey(
      Buffer.from(fromPrivateKey, 'base64'),
    )

    const fromAta = await this.ensureAta(fromOwner)
    const toAta = await this.ensureAta(toOwner)

    console.log({
      fromPublicKey,
      toPublicKey,
      fromAta: fromAta.toBase58(),
      toAta: toAta.toBase58(),
    })
    
    const decimals = 2
    const amountWithDecimals = amount * 10 ** decimals

    const signature = await transferChecked(
      this.connection,
      this.payer,
      fromAta,
      this.copMint,
      toAta,
      fromKeypair,
      amountWithDecimals,
      decimals,
    )

    return { success: true, txHash: signature }
  } catch (err: any) {
    console.error("🔥 FULL ERROR:", err)
    console.error("🔥 STRING:", err?.toString?.())

    return {
      success: false,
      error: err?.message || err?.toString?.() || JSON.stringify(err),
    }
  }
}

  async checkTransaction(txHash: string): Promise<TransactionCheckResult> {
    const tx = await this.connection.getTransaction(txHash, {
      maxSupportedTransactionVersion: 0,
      // En testnet las txs pueden tardar en propagarse al RPC
      commitment: 'confirmed',
    })

    if (tx === null) {
      return { status: 'pending' }
    }

    if (tx.meta?.err) {
      return { status: 'failed', reason: JSON.stringify(tx.meta.err) }
    }

    return { status: 'confirmed' }
  }
}