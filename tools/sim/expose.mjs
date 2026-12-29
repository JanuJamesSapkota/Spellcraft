// Vite plugin: hands the Phaser game to a test page without touching the source.
export const expose = {
  name: 'expose-game',
  enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/src/main.js')) return code.replace('new Phaser.Game(', 'window.spellcraft = new Phaser.Game(');
  }
};
