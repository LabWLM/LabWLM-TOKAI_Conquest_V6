'use strict';
const botFolder = require('./bot-folder.cjs');
const fs = require('node:fs');

// Resolve against the combined program. A local variable with the same name
// as a global must never create a dependency.
module.exports = function dependencies(ts, program, file, ranges, log, profile, origins, strings) {
  const source = program.getSourceFile(file);
  const checker = program.getTypeChecker();
  const line = node => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const part = node => {
    const row = line(node);
    return ranges.find(r => row <= r[1]);
  };
  const owners = new Map(), links = new Map(), api = new Map();
  for (const stmt of source.statements) {
    const decls = ts.isVariableStatement(stmt) ? stmt.declarationList.declarations : [stmt];
    for (const d of decls) {
      if (!d.name) continue;
      function register(name) {
        if (ts.isIdentifier(name)) owners.set(checker.getSymbolAtLocation(name),part(stmt)[2]);
        else if (name.elements) for (const e of name.elements) if (e.name) register(e.name);
      }
      register(d.name);
    }
  }

  // Trace property writes through local names and statically resolved calls.
  // Symbols keep unrelated locals with identical spelling separate.
  const sources = new Map();
  function bind(id, value) {
    if (!id || !value) return;
    value=ts.skipOuterExpressions(value);
    if (ts.isArrayBindingPattern(id) && ts.isArrayLiteralExpression(value)) {
      id.elements.forEach((e,i)=>bind(e.name,value.elements[i]));
      return;
    }
    if (ts.isObjectBindingPattern(id) && ts.isObjectLiteralExpression(value)) {
      for (const e of id.elements) {
        const prop=value.properties.find(p=>p.name?.getText()===(e.propertyName||e.name).getText());
        if (prop) bind(e.name,prop.initializer || prop.name);
      }
      return;
    }
    if (!ts.isIdentifier(id)) return;
    const sym = checker.getSymbolAtLocation(id);
    if (!sym) return;
    if (!sources.has(sym)) sources.set(sym,[]);
    sources.get(sym).push(value);
  }
  function collect(n) {
    if (ts.isVariableDeclaration(n) || ts.isParameter(n)) bind(n.name,n.initializer);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind===ts.SyntaxKind.EqualsToken) bind(n.left,n.right);
    if (ts.isCallExpression(n)) {
      const fn=checker.getResolvedSignature(n)?.declaration;
      if (fn?.getSourceFile()===source)
        n.arguments.forEach((arg,i)=>bind(fn.parameters[i]?.name,arg));
    }
    ts.forEachChild(n,collect);
  }
  collect(source);
  const writes = [];
  function trace(expr, path, node, seen=new Set()) {
    expr=ts.skipOuterExpressions(expr);
    if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
      const key=ts.isPropertyAccessExpression(expr) ? '.'+expr.name.text :
        ts.isStringLiteral(expr.argumentExpression) ? '.'+expr.argumentExpression.text : '[]';
      return trace(expr.expression,key+path,node,seen);
    }
    if (ts.isConditionalExpression(expr)) {
      trace(expr.whenTrue,path,node,seen);
      trace(expr.whenFalse,path,node,seen);
      return;
    }
    if (ts.isCallExpression(expr)) {
      const fn=checker.getResolvedSignature(expr)?.declaration;
      if (!fn?.body || fn.getSourceFile()!==source) return;
      const body=fn.body, result=ts.isBlock(body) ?
        (body.statements.length===1 && ts.isReturnStatement(body.statements[0]) ? body.statements[0].expression : null) : body;
      if (!result || !ts.isIdentifier(result)) return;
      const index=fn.parameters.findIndex(p=>p.name.getText()===result.text);
      if (expr.arguments[index]) trace(expr.arguments[index],path,node,seen);
      return;
    }
    if (!ts.isIdentifier(expr)) return;
    const sym=checker.getSymbolAtLocation(expr);
    if (!sym || seen.has(sym)) return;
    if (path) writes.push([sym,node]);
    const owner=owners.get(sym), [start,,caller]=part(node);
    if (owner && owner!==caller && path) {
      const key=caller+' '+owner+' !'+sym.name+path;
      if (!links.has(key)) links.set(key,caller+':'+(line(node)-start+1));
    }
    seen.add(sym);
    const inputs=sources.get(sym)||[];
    // A straight-line reassignment replaces an earlier alias in the same block.
    const last=inputs.findLast(v=>ts.isBinaryExpression(v.parent) &&
      ts.isExpressionStatement(v.parent.parent) && v.end<node.pos &&
      v.parent.parent.parent===ts.findAncestor(node,ts.isBlock));
    for (const value of inputs) if (!last || value.pos>=last.pos) trace(value,path,node,seen);
    seen.delete(sym);
  }

  function visit(n) {
    if ((ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) &&
        (ts.isAssignmentTarget(n) || ts.isDeleteExpression(n.parent))) trace(n,'',n);
    if (ts.isIdentifier(n)) {
      const sym = ts.isShorthandPropertyAssignment(n.parent)
        ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n);
      const owner = sym && owners.get(sym);
      if (owner && owner !== part(n)[2]) record(n, owner, sym);
    }
    ts.forEachChild(n, visit);
  }
  function record(n, owner, sym) {
    const [start,,caller] = part(n);
    let member = n, name = sym.name;
    // Distinguish individual class methods and container operations.
    while (member.parent.expression === member) {
      const next = member.parent;
      if (ts.isPropertyAccessExpression(next)) name += '.' + next.name.text;
      else if (ts.isElementAccessExpression(next))
        name += ts.isStringLiteral(next.argumentExpression) ? '.' + next.argumentExpression.text : '[]';
      else if (!ts.isParenthesizedExpression(next) && !ts.isNonNullExpression(next) &&
               !ts.isAsExpression(next) && !ts.isTypeAssertionExpression(next)) break;
      member = next;
    }
    const p = member.parent;
    // TS 5.9 follows destructuring, defaults, rest elements and for-in/of targets.
    const write = ts.isAssignmentTarget(member) || ts.isDeleteExpression(p);
    const key = [caller,owner,write ? '!'+name : name].join(' ');
    if (!links.has(key)) links.set(key,caller+':'+(line(n)-start+1));
    const signature = checker.getTypeAtLocation(member).getCallSignatures()[0];
    if (signature?.declaration?.getSourceFile() === source) api.set(owner+' '+name,checker.signatureToString(signature,member,ts.TypeFormatFlags.NoTruncation));
  }
  visit(source);

  const byPair = new Map();
  for (const key of [...links.keys()].sort()) {
    const [caller,owner,name] = key.split(' ');
    const pair = caller+' '+owner;
    if (!byPair.has(pair)) byPair.set(pair,[]);
    byPair.get(pair).push(name);
  }
  const report = [...byPair].map(([pair,names]) => pair+' '+names.join(' ')).join('\n')+'\n';
  fs.writeFileSync('04_検査結果/'+botFolder(profile)+'/dependencies.txt',report);
  fs.writeFileSync('04_検査結果/'+botFolder(profile)+'/public-api.txt',[...api.keys()].sort().map(k=>k+api.get(k)).join('\n')+'\n');
  const dir = '04_検査結果/'+botFolder(profile)+'/';
  const edges = new Map();
  for (const pair of byPair.keys()) {
    const [a,b] = pair.split(' ');
    if (!edges.has(a)) edges.set(a,[]);
    edges.get(a).push(b);
  }
  const seen = new Set(), stack = [], cycles = [];
  function walk(file) {
    if (stack.includes(file)) {
      cycles.push([...stack.slice(stack.indexOf(file)),file].join(' -> '));
      return;
    }
    if (seen.has(file)) return;
    seen.add(file);
    stack.push(file);
    for (const next of edges.get(file)||[]) walk(next);
    stack.pop();
  }
  for (const file of edges.keys()) walk(file);
  fs.writeFileSync(dir+'cycles.txt',cycles.join('\n'));
  if (cycles.length) console.warn('Review cycles: '+dir+'cycles.txt');
  const graph = ['digraph project {', ...[...byPair.keys()].map(pair => {
    const [caller, owner] = pair.split(' ');
    return '  '+JSON.stringify(caller)+' -> '+JSON.stringify(owner)+';';
  }), '}'];
  fs.writeFileSync(dir+'graph.dot',graph.join('\n')+'\n');
  require('./reports.cjs')(ts,checker,source,ranges,profile,byPair,cycles,writes,origins,log,strings);
  log('Generated 03_開発資料/'+botFolder(profile)+'/ (variables, parameters, dependencies)');
  const allowed = new Set();
  for (const row of fs.readFileSync(profile==='custom'?'05_許可する依存関係/カスタムBOT_依存許可一覧.txt':'05_許可する依存関係/標準BOT_依存許可一覧.txt','utf8').split(/\r?\n/)) {
    if (!row.trim() || row.startsWith('#')) continue;
    const [caller,owner,...names] = row.trim().split(/\s+/);
    for (const name of names) allowed.add([caller,owner,name].join(' '));
  }
  const bad = [...links.keys()].filter(key=>!allowed.has(key));
  const stale = [...allowed].filter(key=>!links.has(key));
  if (bad.length || stale.length) {
    const details = bad.map(key=>'NEW '+links.get(key)+' '+key).concat(stale.map(key=>'UNUSED '+key));
    fs.writeFileSync('04_検査結果/'+botFolder(profile)+'/dependency-errors.txt',details.join('\n')+'\n');
    throw Error('Dependency contract changed. Review 04_検査結果/'+botFolder(profile)+'/dependency-errors.txt\n'+details.slice(0,6).join('\n'));
  }
  fs.writeFileSync('04_検査結果/'+botFolder(profile)+'/dependency-errors.txt','');
  log('PASS dependencies: '+byPair.size+' file pairs, '+links.size+' named references');
};
