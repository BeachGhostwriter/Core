import bcrypt from 'bcryptjs'
import crypto from 'crypto'

// Some users were migrated from an earlier scrypt-hashed login system
// (format: "salt:hashHex") rather than created here with bcrypt. Accept both.
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith('$2')) {
    return bcrypt.compare(password, storedHash)
  }
  const [salt, hashHex] = storedHash.split(':')
  if (!salt || !hashHex) return false
  const hash = crypto.scryptSync(password, salt, 64)
  const storedBuf = Buffer.from(hashHex, 'hex')
  if (storedBuf.length !== hash.length) return false
  return crypto.timingSafeEqual(storedBuf, hash)
}
