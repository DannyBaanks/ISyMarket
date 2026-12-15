import {test,expect} from 'bun:test';
import {initial,menu,snapshot,receive,advance,command,changeItem} from './negocio.js';
import {understand} from './codia.js';
const order={id:'sim_'+'1'.repeat(32),qty:[2,1,0,0,0,0],rev:1};

test('El vendedor calcula el pedido y los reintentos conservan el folio',()=>{
  const s=initial();
  const one=receive(s,{...order,paid:true,total:1,step:3});
  expect(one.total).toBe(7500);
  expect(one.step).toBe(0);
  expect(one.paid).toBeUndefined();
  expect(receive(s,order)).toBe(one);
  expect(s.orders.length).toBe(1);
  expect(snapshot(s).orders).toBeUndefined();
  expect(snapshot(s).items[0].aliases).toBeUndefined();
  advance(s,one.id,0);
  expect(()=>advance(s,one.id,0)).toThrow();
  advance(s,one.id,1);
  advance(s,one.id,2);
  expect(()=>advance(s,one.id,3)).toThrow();
  expect(one.paid).toBeUndefined();
});
test('Menú vencido, cantidades inválidas y confirmación de cambios',()=>{
  const s=initial();
  for(const qty of [[],null,[-1,1,0,0,0,0],[21,1,0,0,0,0],[0,0,0,0,0,0],[1.1,1,0,0,0,0],['1',1,0,0,0,0]])
    expect(()=>receive(s,{...order,qty})).toThrow();
  const cmd=command(s,'Se acabaron las conchas');
  expect(cmd.available).toBe(false);
  expect(understand('dos cafés y una concha',menu(s)).total).toBe(7500);
  changeItem(s,cmd.i,'Concha','15',cmd.available,'concha');
  expect(()=>receive(s,order)).toThrow();
  expect(understand('dos cafés y una concha',menu(s)).total).toBeUndefined();
  expect(snapshot(s).items.length).toBe(5);
  expect(command(s,'Ya hay conchas').available).toBe(true);
  expect(s.orders.length).toBe(0);
});
test('Un catálogo alimenta el dictado y el menú sin cambiar pedidos anteriores',()=>{
  const s=initial(),prior=receive(s,order);
  changeItem(s,0,'Café','31,75',true,'cafe');
  changeItem(s,6,'Tamal','22',true,'item');
  expect(understand('un café y dos tamales',menu(s)).total).toBe(7575);
  expect(prior.total).toBe(7500);
  expect(()=>changeItem(s,7,'cafe','1',true,'item')).toThrow();
  expect(()=>changeItem(s,7,'<b>','1',true,'item')).toThrow();
  expect(()=>changeItem(s,7,'té','-2',true,'item')).toThrow();
  advance(s,prior.id,0,true);
  expect(prior.step).toBe(4);
  expect(()=>advance(s,prior.id,4)).toThrow();
});
test('Límite de pedidos pendientes con cancelación y reintento',()=>{
  const s=initial();
  for(let i=0;i<30;i++)receive(s,{...order,id:'sim_'+String(i).padStart(32,'0')});
  expect(()=>receive(s,order)).toThrow();
  advance(s,s.orders[0].id,0,true);
  expect(receive(s,order).step).toBe(0);
});
