import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { argon2id } from '@noble/hashes/argon2.js';
import { CloudIdentity, ttl } from '../../src/market/cloud_identity.js';
const hash=s=>createHash('sha256').update(s).digest('hex');

function fixture() {
  const db=new Database(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  const sql={exec(statement,...args){
    if(!args.length){ db.exec(statement); return; }
    const rows=db.query(statement).all(...args);
    return {toArray:()=>rows};
  }};
  let t=Date.now();
  const accounts=new CloudIdentity({sql,transactionSync:f=>db.transaction(f).immediate()},
    (password,salt)=>Buffer.from(argon2id(password,salt,{m:19456,t:2,p:1,dkLen:32})),()=>t);
  return {db,accounts,advance:ms=>{t+=ms}};
}
const sample=()=>({name:'Miga',email:'miga@ejemplo.test',password:crypto.randomUUID(),invite:crypto.randomUUID()});

test('Solo la invitación vigente crea un perfil ficticio. El teléfono puede leerlo hasta cerrar sesión.',()=>{
  const {db,accounts:a,advance}=fixture();
  try{
    const x=sample(), allowed=hash(x.invite);
    expect(()=>a.login(x,true,undefined)).toThrow();
    expect(()=>a.login({...x,email:'real@example.org'},true,allowed)).toThrow();
    const first=a.login(x,true,allowed);
    expect(()=>a.login({...x,email:'otro@ejemplo.test'},true,allowed)).toThrow();
    expect(()=>a.login({...x,password:crypto.randomUUID()},false)).toThrow();
    const y={...sample(),email:'otra@ejemplo.test'};
    const second=a.login(y,true,hash(y.invite));
    expect(()=>a.start(second.token,first.user.id)).toThrow();
    expect(()=>a.rename(second.token,{id:first.user.id,name:'Cambio'})).toThrow();
    const code=()=>a.start(first.token,first.user.id).code;
    const old=code(), fresh=code();
    expect(()=>a.redeem(old)).toThrow();
    advance(120000);
    expect(()=>a.redeem(fresh)).toThrow();
    const valid=code(), device=a.redeem(valid);
    expect(()=>a.redeem(valid)).toThrow();
    expect(()=>a.owner(device.token,'web')).toThrow();
    expect(()=>a.logout(device.token,'phone',true)).toThrow();
    expect(()=>a.rename(device.token,{id:first.user.id,name:'Cambio'})).toThrow();
    a.rename(first.token,{id:first.user.id,name:'Horno'});
    expect(a.profile(a.owner(device.token,'phone')).name).toBe('Horno');
    const rows=JSON.stringify(['accounts','sessions','pairs','events'].map(t=>db.query('SELECT * FROM '+t).all()));
    for(const secret of [x.password,x.invite,first.token,device.token])expect(rows.includes(secret)).toBe(false);
    const pending=code();
    a.logout(first.token,'web',true);
    expect(()=>a.redeem(pending)).toThrow();
    expect(()=>a.owner(device.token,'phone')).toThrow();
    expect(a.owner(second.token,'web')).toBe(second.user.id);
    advance(ttl*1000);
    expect(()=>a.owner(second.token,'web')).toThrow();
  } finally {db.close()}
});

test('Los límites temporales se aplican por origen y al conjunto del piloto',()=>{
  const {db,accounts:a,advance}=fixture();
  try {
    a.limit('pair','a',1,2);
    expect(()=>a.limit('pair','a',1,2)).toThrow();
    a.limit('pair','b',1,2);
    expect(()=>a.limit('pair','c',1,2)).toThrow();
    advance(120001);
    a.limit('pair','a',1,2);
  } finally {db.close()}
});
