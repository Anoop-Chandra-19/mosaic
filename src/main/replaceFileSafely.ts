import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

/*
 * Safe file writes. Writing directly to a file empties it first, so if the write fails
 * partway, both the old and the new content are lost. Instead, these functions write the
 * content to a temporary file in the same folder, flush it to disk, and only then move it
 * to the real name.
 */

/** A hidden temporary file next to `filePath`, with a random part so names never clash. */
function temporarySibling(filePath: string): string {
  return path.join(path.dirname(filePath), `.${path.basename(filePath)}.${randomUUID()}.tmp`);
}

/** The whole content, or its pieces in order so a large file is never one big string. */
export type FileContent = string | Uint8Array | Iterable<string>;

const openNewFile = promisify(fs.open);

/**
 * Creates `filePath`, writes `content` to it, and flushes it to disk.
 *
 * It uses a stream because the disk may accept only part of each write; the stream writes
 * the rest, and fails if the disk stops accepting bytes.
 *
 * The file is opened before the stream starts, and this waits for the stream to close the
 * file before returning. Otherwise the stream opens the file in the background: if the
 * content failed on its first piece, this could return before the file was created, and the
 * caller would delete it too early and leave it behind.
 */
async function writeFlushed(filePath: string, content: FileContent): Promise<void> {
  const pieces = typeof content === 'string' || content instanceof Uint8Array ? [content] : content;
  const fd = await openNewFile(filePath, 'wx');
  const stream = fs.createWriteStream(filePath, { fd, flush: true });
  const closed = new Promise<void>((resolve) => stream.once('close', () => resolve()));
  try {
    await pipeline(pieces, stream);
  } finally {
    await closed;
  }
}

/** Replaces `filePath` with `content`. If anything fails, the old file is left unchanged. */
export async function replaceFileSafely(filePath: string, content: FileContent): Promise<void> {
  const temporary = temporarySibling(filePath);
  try {
    await writeFlushed(temporary, content);
    await fsp.rename(temporary, filePath);
  } catch (error) {
    await fsp.rm(temporary, { force: true });
    throw error;
  }
}

/**
 * Writes `content` to a new file at `filePath`. If a file already has that name, fails with
 * `EEXIST` and changes nothing.
 */
export async function writeNewFileSafely(filePath: string, content: FileContent): Promise<void> {
  const temporary = temporarySibling(filePath);
  try {
    await writeFlushed(temporary, content);
    await publishWithoutReplacing(temporary, filePath);
  } finally {
    await fsp.rm(temporary, { force: true });
  }
}

/**
 * Gives the temporary file the name `filePath`, failing if that name is taken. A hard link
 * does this in one step. Some filesystems can't make hard links (FAT on a USB stick, some
 * network shares); there it checks whether the name is free and then renames, so another
 * program could take the name in between.
 */
async function publishWithoutReplacing(temporary: string, filePath: string): Promise<void> {
  try {
    await fsp.link(temporary, filePath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? '';
    if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV'].includes(code)) throw error;
    if (fs.existsSync(filePath)) {
      throw Object.assign(new Error(`${filePath} already exists`), { code: 'EEXIST' });
    }
    await fsp.rename(temporary, filePath);
  }
}
