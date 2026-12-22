'use strict';
const ts = require('../93_同梱ライブラリ/typescript');

const file = '02_ソースコード/strings.json';
function parse(raw) {
  let data;
  try { data = JSON.parse(raw); }
  catch (err) { throw Error(file+': '+err.message); }
  if (!data || Array.isArray(data) || typeof data!=='object') throw Error(file+' must be a JSON object');
  // JSON.parse keeps only the last occurrence. Inspect the original key tokens as well.
  const tree = ts.parseJsonText(file,raw);
  function visit(n) {
    if (ts.isObjectLiteralExpression(n)) {
      const keys = new Set();
      for (const p of n.properties) {
        const key=p.name.text;
        if (keys.has(key)) {
          const pos=tree.getLineAndCharacterOfPosition(p.getStart(tree));
          throw Error(file+':'+(pos.line+1)+':'+(pos.character+1)+' 重複キー '+key);
        }
        keys.add(key);
      }
    }
    ts.forEachChild(n,visit);
  }
  visit(tree);
  return data;
}

function analyze(source,checker,strings) {
  const values=new Map(), uses=new Map(), dynamic=[], inline=[], missing=[], mismatch=[];
  function flatten(obj,prefix='') {
    for (const [k,v] of Object.entries(obj)) {
      if (v && typeof v==='object' && !Array.isArray(v)) flatten(v,prefix+k+'.');
      else values.set(prefix+k,v);
    }
  }
  flatten(strings);
  const calls=new Map(), reads=[], aliases=new Map(), pass=new Map();
  const decl=n=>checker.getSymbolAtLocation(n)?.valueDeclaration;
  const fixed=n=>n && ts.isVariableDeclaration(n) && (n.parent.flags & ts.NodeFlags.Const);
  const access=n=>ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n);
  const literal=n=>ts.isStringLiteralLike(n)||ts.isNumericLiteral(n);
  const unwrap=n=>{
    while(n && (ts.isParenthesizedExpression(n)||ts.isAsExpression(n)||ts.isNonNullExpression(n)||ts.isSatisfiesExpression(n))) n=n.expression;
    return n;
  };
  function sdk(n,name) {
    return access(n) && ts.isIdentifier(n.expression) && n.expression.text==='mod' &&
      decl(n.expression)?.getSourceFile()!==source &&
      (ts.isPropertyAccessExpression(n)?n.name.text===name:ts.isStringLiteralLike(n.argumentExpression)&&n.argumentExpression.text===name);
  }
  function base(n,depth=0) {
    n=unwrap(n);
    if (sdk(n,'stringkeys')) return true;
    if (depth>8 || !ts.isIdentifier(n)) return false;
    const d=decl(n);
    return fixed(d) && d.initializer && base(d.initializer,depth+1);
  }
  function add(map,key,item) {
    if (!map.has(key)) map.set(key,[]);
    map.get(key).push(item);
  }
  function scan(n) {
    if (ts.isCallExpression(n)) {
      const fn=checker.getResolvedSignature(n)?.declaration;
      if (fn?.getSourceFile()===source) add(calls,fn,n);
      if (sdk(n.expression,'Message') && n.arguments.length) {
        const a=unwrap(n.arguments[0]);
        if (ts.isStringLiteralLike(a)) {
          const count=n.arguments.some(ts.isSpreadElement)?undefined:n.arguments.length-1;
          const expected=a.text.split('{}').length-1;
          const row={key:a.text,site:n,count,expected};
          inline.push(row);
          if (count!==undefined && expected!==count) mismatch.push({...row,inline:true});
        }
        if (ts.isIdentifier(a)) {
          const p=decl(a);
          if (p && ts.isParameter(p) && p.parent.parameters[0]===p) add(pass,p.parent,n.arguments.length-1);
        }
      }
    }
    if (ts.isIdentifier(n)) {
      const d=decl(n);
      if (fixed(d) && n!==d.name) add(aliases,d,n);
    }
    if (access(n) && base(n.expression)) reads.push(n);
    ts.forEachChild(n,scan);
  }
  scan(source);
  // Follow one more layer of formatters such as decimalLabel(key, value).
  for (const [fn,sites] of calls) {
    const counts=pass.get(fn);
    if (!counts) continue;
    for (const call of sites) {
      const arg=call.arguments[0];
      const p=arg && ts.isIdentifier(arg) && decl(arg);
      if (p && ts.isParameter(p) && p.parent.parameters[0]===p && p.parent!==fn) {
        const n=call.arguments.length-1;
        if (counts.includes(n)) add(pass,p.parent,n);
      }
    }
  }

  // Bounded evaluation of string expressions. Never run game code.
  const unknown=[null];
  let budget;
  function expand(expr,env=new Map(),depth=0) {
    const n=unwrap(expr);
    if (!n || depth>14 || --budget<0) return unknown;
    const sub=x=>expand(x,env,depth+1);
    if (literal(n)) return [n.text];
    if (ts.isIdentifier(n)) {
      const d=decl(n);
      if (env.has(d)) return [env.get(d)];
      if (fixed(d)) return sub(d.initializer);
    }
    if (ts.isConditionalExpression(n)) return [...sub(n.whenTrue),...sub(n.whenFalse)];
    if (ts.isArrayLiteralExpression(n)) return n.elements.length>128?unknown:n.elements.flatMap(e=>sub(ts.isSpreadElement(e)?e.expression:e));
    if (ts.isElementAccessExpression(n)) {
      const array=unwrap(n.expression);
      if (literal(array) || (ts.isIdentifier(array) && fixed(decl(array)) && decl(array).initializer && literal(decl(array).initializer))) return unknown;
      const items=sub(n.expression), i=n.argumentExpression;
      return ts.isNumericLiteral(i)?[items[Number(i.text)]??null]:items;
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text==='map') {
      const fn=n.arguments[0];
      if (fn && ts.isArrowFunction(fn) && fn.parameters.length && !ts.isBlock(fn.body)) {
        const items=sub(n.expression.expression);
        if (items.length>128) return unknown;
        return items.flatMap(k=>expand(fn.body,new Map(env).set(fn.parameters[0],k),depth+1));
      }
    }
    const join=(left,right)=>left.length*right.length>128?unknown:
      left.flatMap(a=>right.map(b=>a===null||b===null?null:a+b));
    if (ts.isBinaryExpression(n) && n.operatorToken.kind===ts.SyntaxKind.PlusToken)
      return join(sub(n.left),sub(n.right));
    if (ts.isTemplateExpression(n)) return n.templateSpans.reduce(
      (a,s)=>join(join(a,sub(s.expression)),[s.literal.text]),[n.head.text]);
    return unknown;
  }
  function arity(n,depth=0) {
    if (depth>8) return;
    const up=n.parent;
    if (ts.isParenthesizedExpression(up)||ts.isAsExpression(up)||
        (ts.isConditionalExpression(up)&&up.condition!==n)) return arity(up,depth+1);
    if (fixed(up) && up.initializer===n) {
      const counts=new Set((aliases.get(up)||[]).map(a=>arity(a,depth+1)));
      if (counts.size===1) return [...counts][0];
    }
    if (!ts.isCallExpression(up)||up.arguments[0]!==n||up.arguments.some(ts.isSpreadElement)) return;
    const size=up.arguments.length-1;
    if (sdk(up.expression,'Message')) return size;
    const counts=pass.get(checker.getResolvedSignature(up)?.declaration);
    if (counts) {
      if (new Set(counts).size===1) return counts[0];
      if (counts.includes(size)) return size;
    }
  }
  function record(key,site,count,lookup) {
    const row={key,site,count,lookup};
    if (key===null) {dynamic.push(row);return;}
    add(uses,key,row);
    if (!values.has(key)) {missing.push(row);return;}
    const value=values.get(key);
    if (typeof value==='string' && count!==undefined) {
      const expected=value.split('{}').length-1;
      if (expected!==count) mismatch.push({...row,expected});
    }
  }
  for (const read of reads) {
    let end=read;
    while (access(end.parent) && end.parent.expression===end) end=end.parent;
    const count=arity(end);
    function trace(expr,site,depth,call) {
      const d=expr && ts.isIdentifier(expr)?decl(expr):undefined;
      if (d && ts.isParameter(d) && depth<6 && calls.has(d.parent)) {
        const index=d.parent.parameters.indexOf(d);
        for (const invocation of calls.get(d.parent)) {
          const arg=invocation.arguments[index]??d.initializer;
          if (arg) trace(unwrap(arg),invocation,depth+1,call||invocation);
          else record(null,invocation,undefined,read);
        }
        return;
      }
      // A wrapper may dispatch distinct calls for an omitted optional argument.
      const msg=end.parent, branch=msg.parent;
      if (call && ts.isCallExpression(msg) && ts.isConditionalExpression(branch)) {
        const c=branch.condition;
        if (ts.isBinaryExpression(c)&&c.operatorToken.kind===ts.SyntaxKind.EqualsEqualsEqualsToken &&
            ts.isIdentifier(c.left)&&ts.isIdentifier(c.right)&&c.right.text==='undefined') {
          const param=decl(c.left);
          if (param && ts.isParameter(param) && !param.initializer && param.parent===checker.getResolvedSignature(call)?.declaration) {
            const actual=call.arguments[param.parent.parameters.indexOf(param)];
            const absent=!actual || (ts.isIdentifier(actual)&&actual.text==='undefined');
            if ((branch.whenTrue===msg)!==absent) return;
          }
        }
      }
      let keys=ts.isPropertyAccessExpression(read)?[read.name.text]:expand(expr);
      for (let part=read;part!==end;) {
        part=part.parent;
        const suffix=ts.isPropertyAccessExpression(part)?[part.name.text]:expand(part.argumentExpression);
        keys=keys.length*suffix.length>128?unknown:keys.flatMap(k=>suffix.map(x=>x===null||k===null?null:k+'.'+x));
      }
      for (const key of new Set(keys)) record(key,site,count,read);
    }
    budget=2048;
    trace(ts.isElementAccessExpression(read)?unwrap(read.argumentExpression):read,read,0);
  }
  return {values,uses,dynamic,inline,missing,mismatch,unused:[...values.keys()].filter(k=>!uses.has(k))};
}
module.exports={parse,analyze};
