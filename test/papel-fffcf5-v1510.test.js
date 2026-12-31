const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');
const css=fs.readFileSync(__dirname+'/../styles.css','utf8');
test('papel #FFFCF5 sem bege/creme',()=>{assert.match(css,/#FFFCF5/);assert.doesNotMatch(css,/#FFF8EC|#FBE5BF/i)});
