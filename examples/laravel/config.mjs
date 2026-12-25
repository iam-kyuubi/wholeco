import { tmpdir } from 'node:os'
import { join } from 'node:path'
import php from '../php/config.mjs'
// LARAVEL_DIR is a fresh Laravel app holding these two files; see the php job in .github/workflows/test.yml.
export default { ...php, name: 'Example Laravel shop', cwd: process.env.LARAVEL_DIR, command: ['php', '-S', '127.0.0.1:$PORT', '-t', 'public', 'public/index.php'], env: () => ({ SHOP_STORE: join(tmpdir(), `wholeco-laravel-${process.pid}-${Math.random().toString(36).slice(2)}.json`), PHP_CLI_SERVER_WORKERS: '4' }) }
