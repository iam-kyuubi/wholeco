import { fileURLToPath } from 'node:url'
import python from '../python/config.mjs'
export default { ...python, name: 'Example Django shop', cwd: fileURLToPath(new URL('.', import.meta.url)), command: [python.command[0], 'shop.py', 'runserver', '127.0.0.1:$PORT', '--noreload'] }
