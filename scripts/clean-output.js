const fs = require('node:fs');
const path = require('node:path');

const root = fs.realpathSync(path.resolve(__dirname, '..'));
const output = path.join(root, 'docs-html');
// Only the generated directory directly inside this repository may be removed.
if (path.dirname(output) !== root || path.basename(output) !== 'docs-html') {
  throw new Error('Refusing to clean an unexpected directory');
}
if (fs.existsSync(output)) {
  if (fs.lstatSync(output).isSymbolicLink() || fs.realpathSync(output) !== output) {
    throw new Error('Refusing to follow a link while cleaning build output');
  }
  fs.rmSync(output, {recursive: true, force: true});
}
