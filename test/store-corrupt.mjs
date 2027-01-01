// A corrupt simplelift_v1 blob must be kept under simplelift_v1_corrupt, not overwritten by the next save.
import fs from 'fs';import assert from 'assert';
const bad='{"plans":[{"id":"a"}],"history":[ TRUNCATED';const st={simplelift_v1:bad};
globalThis.localStorage={getItem:k=>st[k]??null,setItem:(k,v)=>{st[k]=v},removeItem:k=>delete st[k]};
const S=new Function(fs.readFileSync(new URL('../store.js',import.meta.url),'utf8')+';return Store')();
S.setActive('x');
assert.equal(st.simplelift_v1_corrupt,bad);assert.ok(JSON.parse(st.simplelift_v1));
console.log('store-corrupt: ok');
