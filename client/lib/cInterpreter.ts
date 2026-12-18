/**
 * Sandbox local de execução C / C++ no navegador.
 * Suporta variáveis (int, long, float, double, char, bool, string), arrays 1D,
 * funções com recursão, if/else, for, while, do-while, break/continue, return,
 * printf, puts, scanf, cout << ... << endl e cin >> ... lendo da entrada stdin.
 */

export interface CCppExecutionOutput {
  stdout: string;
  stderr: string;
  exitCode: number;
}

type Val = number | string | boolean | Val[];

interface Token {
  type: 'num' | 'str' | 'char' | 'ident' | 'op' | 'punct';
  value: string;
  line: number;
}

type ExprNode =
  | { kind: 'lit'; value: number | string | boolean }
  | { kind: 'var'; name: string }
  | { kind: 'index'; name: string; idx: ExprNode }
  | { kind: 'arrayLit'; items: ExprNode[] }
  | { kind: 'unary'; op: string; expr: ExprNode }
  | { kind: 'update'; op: '++' | '--'; prefix: boolean; target: ExprNode }
  | { kind: 'binary'; op: string; left: ExprNode; right: ExprNode }
  | { kind: 'ternary'; cond: ExprNode; thenExpr: ExprNode; elseExpr: ExprNode }
  | { kind: 'assign'; op: string; target: ExprNode; value: ExprNode }
  | { kind: 'call'; name: string; args: ExprNode[] }
  | { kind: 'method'; target: ExprNode; method: string; args: ExprNode[] };

type StmtNode =
  | { kind: 'block'; body: StmtNode[] }
  | { kind: 'varDecl'; varType: string; decls: { name: string; arraySize?: ExprNode | null; init?: ExprNode | null }[] }
  | { kind: 'expr'; expr: ExprNode }
  | { kind: 'if'; cond: ExprNode; thenBranch: StmtNode; elseBranch: StmtNode | null }
  | { kind: 'while'; cond: ExprNode; body: StmtNode; doWhile?: boolean }
  | { kind: 'for'; init: StmtNode | null; cond: ExprNode | null; post: ExprNode | null; body: StmtNode }
  | { kind: 'return'; expr: ExprNode | null }
  | { kind: 'break' }
  | { kind: 'continue' }
  | { kind: 'cin'; targets: ExprNode[] }
  | { kind: 'cout'; items: ExprNode[] };

interface FuncDef {
  returnType: string;
  name: string;
  params: { type: string; name: string; isArray?: boolean }[];
  body: StmtNode;
}

class ReturnSignal {
  constructor(public value: Val) {}
}
class BreakSignal {}
class ContinueSignal {}

const TYPE_KEYWORDS = new Set([
  'void',
  'int',
  'long',
  'short',
  'float',
  'double',
  'char',
  'bool',
  'string',
  'unsigned',
  'signed',
  'const',
  'size_t',
  'auto',
]);

const MULTI_OPS = [
  '<<=',
  '>>=',
  '++',
  '--',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '<<',
  '>>',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '::',
];

function decodeEscapes(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '\r')
    .replace(/\\0/g, '\0')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

function preprocessAndTokenize(source: string): Token[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const defines = new Map<string, string>();
  const cleanedLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const defMatch = trimmed.match(/^#\s*define\s+([A-Za-z_]\w*)\s+(.+)$/);
    if (defMatch) {
      defines.set(defMatch[1], defMatch[2].trim());
      cleanedLines.push('');
      continue;
    }
    if (trimmed.startsWith('#')) {
      cleanedLines.push('');
      continue;
    }
    cleanedLines.push(line);
  }

  let code = cleanedLines.join('\n');
  if (defines.size > 0) {
    for (const [macro, repl] of defines.entries()) {
      const re = new RegExp(`\\b${macro}\\b`, 'g');
      code = code.replace(re, repl);
    }
  }

  const tokens: Token[] = [];
  let i = 0;
  let lineNum = 1;

  while (i < code.length) {
    const ch = code[i];

    if (ch === '\n') {
      lineNum++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Line comment
    if (ch === '/' && code[i + 1] === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }

    // Block comment
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') lineNum++;
        i++;
      }
      i += 2;
      continue;
    }

    // String literal
    if (ch === '"') {
      let raw = '';
      i++;
      while (i < code.length && code[i] !== '"') {
        if (code[i] === '\\' && i + 1 < code.length) {
          raw += code[i] + code[i + 1];
          i += 2;
        } else {
          if (code[i] === '\n') lineNum++;
          raw += code[i++];
        }
      }
      i++;
      tokens.push({ type: 'str', value: decodeEscapes(raw), line: lineNum });
      continue;
    }

    // Char literal
    if (ch === "'") {
      let raw = '';
      i++;
      while (i < code.length && code[i] !== "'") {
        if (code[i] === '\\' && i + 1 < code.length) {
          raw += code[i] + code[i + 1];
          i += 2;
        } else {
          raw += code[i++];
        }
      }
      i++;
      tokens.push({ type: 'char', value: decodeEscapes(raw), line: lineNum });
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || ''))) {
      let numStr = '';
      if (ch === '0' && (code[i + 1] === 'x' || code[i + 1] === 'X')) {
        numStr = code.slice(i, i + 2);
        i += 2;
        while (i < code.length && /[0-9a-fA-F]/.test(code[i])) numStr += code[i++];
      } else {
        while (i < code.length && /[0-9.]/.test(code[i])) numStr += code[i++];
      }
      while (i < code.length && /[uUlLfF]/.test(code[i])) i++;
      tokens.push({ type: 'num', value: numStr, line: lineNum });
      continue;
    }

    // Identifier
    if (/[A-Za-z_]/.test(ch)) {
      let ident = '';
      while (i < code.length && /[A-Za-z0-9_]/.test(code[i])) ident += code[i++];
      tokens.push({ type: 'ident', value: ident, line: lineNum });
      continue;
    }

    // Multi-char operators
    const matchedMulti = MULTI_OPS.find((op) => code.startsWith(op, i));
    if (matchedMulti) {
      tokens.push({ type: 'op', value: matchedMulti, line: lineNum });
      i += matchedMulti.length;
      continue;
    }

    // Punctuation
    if ('(){}[];,:'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch, line: lineNum });
      i++;
      continue;
    }

    // Single operators
    if ('+-*/%<>=!&|^~?.'.includes(ch)) {
      tokens.push({ type: 'op', value: ch, line: lineNum });
      i++;
      continue;
    }

    throw new Error(`Caractere inesperado '${ch}' na linha ${lineNum}.`);
  }

  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token | null {
    return this.tokens[this.pos + offset] || null;
  }

  private next(): Token {
    const t = this.tokens[this.pos];
    if (!t) throw new Error('Fim inesperado do código fonte.');
    this.pos++;
    return t;
  }

  private match(val: string): boolean {
    const t = this.peek();
    if (t && t.value === val) {
      this.pos++;
      return true;
    }
    return false;
  }

  private expect(val: string): Token {
    const t = this.peek();
    if (!t || t.value !== val) {
      const line = t ? t.line : 'final';
      throw new Error(`Esperado '${val}' próximo à linha ${line}, encontrado '${t?.value || 'EOF'}'.`);
    }
    this.pos++;
    return t;
  }

  private isTypeStart(offset = 0): boolean {
    const t = this.peek(offset);
    if (!t || t.type !== 'ident') return false;
    if (t.value === 'std' && this.peek(offset + 1)?.value === '::') {
      return this.peek(offset + 2)?.value === 'string';
    }
    return TYPE_KEYWORDS.has(t.value);
  }

  private readTypeName(): string {
    const parts: string[] = [];
    while (this.peek()) {
      const t = this.peek()!;
      if (t.value === 'std' && this.peek(1)?.value === '::') {
        this.next();
        this.next();
        if (this.peek()?.type === 'ident') {
          parts.push(this.next().value);
        }
        continue;
      }
      if (t.type === 'ident' && TYPE_KEYWORDS.has(t.value)) {
        const val = this.next().value;
        if (val !== 'const') parts.push(val);
        continue;
      }
      break;
    }
    while (this.peek()?.value === '*' || this.peek()?.value === '&') {
      this.next();
    }
    return parts.join(' ') || 'int';
  }

  parseProgram(): { globals: StmtNode[]; functions: FuncDef[] } {
    const globals: StmtNode[] = [];
    const functions: FuncDef[] = [];

    while (this.peek()) {
      // using namespace std;
      if (this.peek()?.value === 'using') {
        while (this.peek() && this.peek()!.value !== ';') this.next();
        this.match(';');
        continue;
      }

      if (!this.isTypeStart()) {
        const t = this.peek()!;
        throw new Error(`Declaração inválida '${t.value}' na linha ${t.line}.`);
      }

      const retType = this.readTypeName();
      const nameTok = this.next();
      if (nameTok.type !== 'ident') {
        throw new Error(`Nome de função ou variável inválido na linha ${nameTok.line}.`);
      }

      if (this.peek()?.value === '(') {
        this.expect('(');
        const params: { type: string; name: string; isArray?: boolean }[] = [];
        if (this.peek()?.value !== ')') {
          if (this.peek()?.value === 'void' && this.peek(1)?.value === ')') {
            this.next();
          } else {
            do {
              const pType = this.readTypeName();
              const pName = this.next().value;
              let isArray = false;
              if (this.match('[')) {
                isArray = true;
                if (this.peek()?.value !== ']') this.parseExpr();
                this.expect(']');
              }
              params.push({ type: pType, name: pName, isArray });
            } while (this.match(','));
          }
        }
        this.expect(')');
        if (this.match(';')) {
          // Forward declaration
          continue;
        }
        const body = this.parseBlock();
        functions.push({ returnType: retType, name: nameTok.value, params, body });
      } else {
        // Global variable declaration
        const decls = this.parseVarDeclaratorList(nameTok.value);
        this.expect(';');
        globals.push({ kind: 'varDecl', varType: retType, decls });
      }
    }

    return { globals, functions };
  }

  private parseVarDeclaratorList(firstName: string) {
    const decls: { name: string; arraySize?: ExprNode | null; init?: ExprNode | null }[] = [];
    let currentName = firstName;
    while (true) {
      let arraySize: ExprNode | null = null;
      let hasBracket = false;
      if (this.match('[')) {
        hasBracket = true;
        if (this.peek()?.value !== ']') {
          arraySize = this.parseExpr();
        }
        this.expect(']');
      }
      let init: ExprNode | null = null;
      if (this.match('=')) {
        if (this.peek()?.value === '{') {
          init = this.parseArrayLiteral();
        } else {
          init = this.parseExpr();
        }
      }
      decls.push({
        name: currentName,
        arraySize: hasBracket ? arraySize || { kind: 'lit', value: -1 } : null,
        init,
      });
      if (!this.match(',')) break;
      currentName = this.next().value;
    }
    return decls;
  }

  private parseArrayLiteral(): ExprNode {
    this.expect('{');
    const items: ExprNode[] = [];
    if (this.peek()?.value !== '}') {
      do {
        if (this.peek()?.value === '}') break;
        items.push(this.parseExpr());
      } while (this.match(','));
    }
    this.expect('}');
    return { kind: 'arrayLit', items };
  }

  private parseBlock(): StmtNode {
    this.expect('{');
    const body: StmtNode[] = [];
    while (this.peek() && this.peek()!.value !== '}') {
      body.push(this.parseStatement());
    }
    this.expect('}');
    return { kind: 'block', body };
  }

  private parseStatement(): StmtNode {
    const t = this.peek();
    if (!t) throw new Error('Declaração esperada.');

    if (t.value === '{') return this.parseBlock();

    if (this.match(';')) return { kind: 'block', body: [] };

    if (t.value === 'if') {
      this.next();
      this.expect('(');
      const cond = this.parseExpr();
      this.expect(')');
      const thenBranch = this.parseStatement();
      let elseBranch: StmtNode | null = null;
      if (this.match('else')) {
        elseBranch = this.parseStatement();
      }
      return { kind: 'if', cond, thenBranch, elseBranch };
    }

    if (t.value === 'while') {
      this.next();
      this.expect('(');
      const cond = this.parseExpr();
      this.expect(')');
      const body = this.parseStatement();
      return { kind: 'while', cond, body };
    }

    if (t.value === 'do') {
      this.next();
      const body = this.parseStatement();
      this.expect('while');
      this.expect('(');
      const cond = this.parseExpr();
      this.expect(')');
      this.expect(';');
      return { kind: 'while', cond, body, doWhile: true };
    }

    if (t.value === 'for') {
      this.next();
      this.expect('(');
      let init: StmtNode | null = null;
      if (!this.match(';')) {
        if (this.isTypeStart()) {
          const vType = this.readTypeName();
          const firstName = this.next().value;
          const decls = this.parseVarDeclaratorList(firstName);
          this.expect(';');
          init = { kind: 'varDecl', varType: vType, decls };
        } else {
          const e = this.parseExpr();
          this.expect(';');
          init = { kind: 'expr', expr: e };
        }
      }
      let cond: ExprNode | null = null;
      if (!this.match(';')) {
        cond = this.parseExpr();
        this.expect(';');
      }
      let post: ExprNode | null = null;
      if (this.peek()?.value !== ')') {
        post = this.parseExpr();
      }
      this.expect(')');
      const body = this.parseStatement();
      return { kind: 'for', init, cond, post, body };
    }

    if (t.value === 'return') {
      this.next();
      let expr: ExprNode | null = null;
      if (this.peek()?.value !== ';') {
        expr = this.parseExpr();
      }
      this.expect(';');
      return { kind: 'return', expr };
    }

    if (t.value === 'break') {
      this.next();
      this.expect(';');
      return { kind: 'break' };
    }

    if (t.value === 'continue') {
      this.next();
      this.expect(';');
      return { kind: 'continue' };
    }

    // Handle std::cout or cout << ...
    if (
      (t.value === 'cout' || (t.value === 'std' && this.peek(1)?.value === '::' && this.peek(2)?.value === 'cout')) &&
      this.findUpcomingShift(t.value === 'std' ? 3 : 1) === '<<'
    ) {
      if (t.value === 'std') {
        this.next();
        this.next();
      }
      this.next();
      const items: ExprNode[] = [];
      while (this.match('<<')) {
        items.push(this.parseShiftOperand());
      }
      this.expect(';');
      return { kind: 'cout', items };
    }

    // Handle std::cin or cin >> ...
    if (
      (t.value === 'cin' || (t.value === 'std' && this.peek(1)?.value === '::' && this.peek(2)?.value === 'cin')) &&
      this.findUpcomingShift(t.value === 'std' ? 3 : 1) === '>>'
    ) {
      if (t.value === 'std') {
        this.next();
        this.next();
      }
      this.next();
      const targets: ExprNode[] = [];
      while (this.match('>>')) {
        targets.push(this.parsePostfix());
      }
      this.expect(';');
      return { kind: 'cin', targets };
    }

    if (this.isTypeStart()) {
      const vType = this.readTypeName();
      const firstName = this.next().value;
      const decls = this.parseVarDeclaratorList(firstName);
      this.expect(';');
      return { kind: 'varDecl', varType: vType, decls };
    }

    const expr = this.parseExpr();
    this.expect(';');
    return { kind: 'expr', expr };
  }

  private findUpcomingShift(offset: number): string | null {
    return this.peek(offset)?.value || null;
  }

  private parseShiftOperand(): ExprNode {
    if (this.peek()?.value === 'std' && this.peek(1)?.value === '::') {
      this.next();
      this.next();
    }
    return this.parseAddSub();
  }

  private parseExpr(): ExprNode {
    return this.parseAssign();
  }

  private parseAssign(): ExprNode {
    const left = this.parseTernary();
    const t = this.peek();
    if (t && ['=', '+=', '-=', '*=', '/=', '%='].includes(t.value)) {
      this.next();
      const right = this.parseAssign();
      return { kind: 'assign', op: t.value, target: left, value: right };
    }
    return left;
  }

  private parseTernary(): ExprNode {
    const cond = this.parseLogicalOr();
    if (this.match('?')) {
      const thenExpr = this.parseExpr();
      this.expect(':');
      const elseExpr = this.parseTernary();
      return { kind: 'ternary', cond, thenExpr, elseExpr };
    }
    return cond;
  }

  private parseLogicalOr(): ExprNode {
    let left = this.parseLogicalAnd();
    while (this.match('||')) {
      left = { kind: 'binary', op: '||', left, right: this.parseLogicalAnd() };
    }
    return left;
  }

  private parseLogicalAnd(): ExprNode {
    let left = this.parseBitwiseOr();
    while (this.match('&&')) {
      left = { kind: 'binary', op: '&&', left, right: this.parseBitwiseOr() };
    }
    return left;
  }

  private parseBitwiseOr(): ExprNode {
    let left = this.parseBitwiseXor();
    while (this.match('|')) {
      left = { kind: 'binary', op: '|', left, right: this.parseBitwiseXor() };
    }
    return left;
  }

  private parseBitwiseXor(): ExprNode {
    let left = this.parseBitwiseAnd();
    while (this.match('^')) {
      left = { kind: 'binary', op: '^', left, right: this.parseBitwiseAnd() };
    }
    return left;
  }

  private parseBitwiseAnd(): ExprNode {
    let left = this.parseEquality();
    while (this.match('&')) {
      left = { kind: 'binary', op: '&', left, right: this.parseEquality() };
    }
    return left;
  }

  private parseEquality(): ExprNode {
    let left = this.parseRelational();
    while (this.peek()?.value === '==' || this.peek()?.value === '!=') {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseRelational() };
    }
    return left;
  }

  private parseRelational(): ExprNode {
    let left = this.parseShift();
    while (['<', '<=', '>', '>='].includes(this.peek()?.value || '')) {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseShift() };
    }
    return left;
  }

  private parseShift(): ExprNode {
    let left = this.parseAddSub();
    while (this.peek()?.value === '<<' || this.peek()?.value === '>>') {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseAddSub() };
    }
    return left;
  }

  private parseAddSub(): ExprNode {
    let left = this.parseMulDiv();
    while (this.peek()?.value === '+' || this.peek()?.value === '-') {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseMulDiv() };
    }
    return left;
  }

  private parseMulDiv(): ExprNode {
    let left = this.parseUnary();
    while (['*', '/', '%'].includes(this.peek()?.value || '')) {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): ExprNode {
    const t = this.peek();
    if (t && (t.value === '++' || t.value === '--')) {
      this.next();
      return { kind: 'update', op: t.value, prefix: true, target: this.parseUnary() };
    }
    if (t && ['!', '-', '+', '~', '&', '*'].includes(t.value)) {
      this.next();
      return { kind: 'unary', op: t.value, expr: this.parseUnary() };
    }
    // Simple C cast e.g. (int)x or (double)x
    if (t?.value === '(' && this.isTypeStart(1)) {
      this.next();
      const castType = this.readTypeName();
      if (this.match(')')) {
        return { kind: 'call', name: `__cast_${castType}`, args: [this.parseUnary()] };
      }
    }
    return this.parsePostfix();
  }

  private parsePostfix(): ExprNode {
    let expr = this.parsePrimary();
    while (this.peek()) {
      if (this.match('[')) {
        const idx = this.parseExpr();
        this.expect(']');
        if (expr.kind === 'var') {
          expr = { kind: 'index', name: expr.name, idx };
        }
        continue;
      }
      if (this.match('.')) {
        const mName = this.next().value;
        const args: ExprNode[] = [];
        if (this.match('(')) {
          if (this.peek()?.value !== ')') {
            do {
              args.push(this.parseExpr());
            } while (this.match(','));
          }
          this.expect(')');
        }
        expr = { kind: 'method', target: expr, method: mName, args };
        continue;
      }
      if (this.peek()?.value === '++' || this.peek()?.value === '--') {
        const op = this.next().value as '++' | '--';
        expr = { kind: 'update', op, prefix: false, target: expr };
        continue;
      }
      break;
    }
    return expr;
  }

  private parsePrimary(): ExprNode {
    const t = this.next();

    if (t.type === 'num') {
      const val = t.value.startsWith('0x') || t.value.startsWith('0X')
        ? parseInt(t.value, 16)
        : t.value.includes('.')
        ? parseFloat(t.value)
        : parseInt(t.value, 10);
      return { kind: 'lit', value: Number.isNaN(val) ? 0 : val };
    }

    if (t.type === 'str') return { kind: 'lit', value: t.value };
    if (t.type === 'char') return { kind: 'lit', value: t.value.length > 0 ? t.value.charCodeAt(0) : 0 };

    if (t.type === 'ident') {
      if (t.value === 'true') return { kind: 'lit', value: true };
      if (t.value === 'false') return { kind: 'lit', value: false };
      if (t.value === 'NULL' || t.value === 'nullptr') return { kind: 'lit', value: 0 };
      if (t.value === 'endl') return { kind: 'lit', value: '\n' };

      let identName = t.value;
      if (identName === 'std' && this.match('::')) {
        identName = this.next().value;
        if (identName === 'endl') return { kind: 'lit', value: '\n' };
      }

      if (this.match('(')) {
        const args: ExprNode[] = [];
        if (this.peek()?.value !== ')') {
          do {
            args.push(this.parseExpr());
          } while (this.match(','));
        }
        this.expect(')');
        return { kind: 'call', name: identName, args };
      }
      return { kind: 'var', name: identName };
    }

    if (t.value === '(') {
      const inside = this.parseExpr();
      this.expect(')');
      return inside;
    }

    throw new Error(`Expressão inesperada '${t.value}' na linha ${t.line}.`);
  }
}

class Env {
  private vars = new Map<string, { type: string; value: Val }>();
  constructor(public parent: Env | null = null) {}

  define(name: string, type: string, value: Val) {
    this.vars.set(name, { type, value });
  }

  getEntry(name: string): { type: string; value: Val } | null {
    if (this.vars.has(name)) return this.vars.get(name)!;
    return this.parent ? this.parent.getEntry(name) : null;
  }

  get(name: string): Val {
    const entry = this.getEntry(name);
    if (!entry) throw new Error(`Variável não declarada: '${name}'.`);
    return entry.value;
  }

  set(name: string, value: Val) {
    if (this.vars.has(name)) {
      const cur = this.vars.get(name)!;
      cur.value = value;
      return;
    }
    if (this.parent) {
      this.parent.set(name, value);
      return;
    }
    throw new Error(`Variável não declarada: '${name}'.`);
  }
}

function formatPrintf(fmt: string, args: Val[]): string {
  let argIdx = 0;
  return fmt.replace(/%(-|\+|0| )?(\d+)?(\.\d+)?([diufFeEgGxXcs%])/g, (match, _flag, width, prec, spec) => {
    if (spec === '%') return '%';
    const val = args[argIdx++];
    if (val === undefined) return match;

    let out = '';
    if (spec === 's') {
      out = String(val);
    } else if (spec === 'c') {
      out = typeof val === 'number' ? String.fromCharCode(val) : String(val).charAt(0);
    } else if (spec === 'd' || spec === 'i') {
      out = String(Math.trunc(Number(val) || 0));
    } else if (spec === 'u') {
      out = String(Math.trunc(Number(val) || 0) >>> 0);
    } else if (spec === 'x') {
      out = (Math.trunc(Number(val) || 0) >>> 0).toString(16);
    } else if (spec === 'X') {
      out = (Math.trunc(Number(val) || 0) >>> 0).toString(16).toUpperCase();
    } else if (spec === 'f' || spec === 'F') {
      const decimals = prec ? parseInt(prec.slice(1), 10) : 6;
      out = (Number(val) || 0).toFixed(decimals);
    } else if (spec === 'g' || spec === 'G') {
      out = String(Number(val) || 0);
    } else {
      out = String(val);
    }

    if (width) {
      const minW = parseInt(width, 10);
      if (out.length < minW) {
        out = out.padStart(minW, ' ');
      }
    }
    return out;
  });
}

function formatForCout(val: Val): string {
  if (typeof val === 'boolean') return val ? '1' : '0';
  return String(val);
}

export function runCCppCode(source: string, stdinText = ''): CCppExecutionOutput {
  const stdoutChunks: string[] = [];
  let steps = 0;
  const MAX_STEPS = 120000;

  const stdinTokens = stdinText
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let stdinPtr = 0;

  const nextStdinToken = (): string | null => {
    if (stdinPtr >= stdinTokens.length) return null;
    return stdinTokens[stdinPtr++];
  };

  try {
    const tokens = preprocessAndTokenize(source);
    const parser = new Parser(tokens);
    const program = parser.parseProgram();

    const funcMap = new Map<string, FuncDef>();
    for (const fn of program.functions) {
      funcMap.set(fn.name, fn);
    }

    const globalEnv = new Env(null);

    const coerceByType = (varType: string, val: Val): Val => {
      if (Array.isArray(val)) return val;
      if (varType.includes('bool')) return Boolean(val);
      if (varType.includes('string')) return String(val);
      if (varType === 'char') {
        return typeof val === 'string' && val.length > 0 ? val.charCodeAt(0) : Math.trunc(Number(val) || 0);
      }
      if (varType.includes('float') || varType.includes('double')) return Number(val) || 0;
      if (varType.includes('int') || varType.includes('long') || varType.includes('short') || varType === 'size_t') {
        return Math.trunc(Number(val) || 0);
      }
      return val;
    };

    const tick = () => {
      steps++;
      if (steps > MAX_STEPS) {
        throw new Error('Tempo limite excedido: possível loop infinito no código C/C++.');
      }
    };

    const evalExpr = (node: ExprNode, env: Env): Val => {
      tick();
      switch (node.kind) {
        case 'lit':
          return node.value;
        case 'var':
          return env.get(node.name);
        case 'index': {
          const arr = env.get(node.name);
          const idx = Math.trunc(Number(evalExpr(node.idx, env)) || 0);
          if (typeof arr === 'string') return arr.charAt(idx) || '';
          if (Array.isArray(arr)) return arr[idx] ?? 0;
          throw new Error(`'${node.name}' não é um array ou string indexável.`);
        }
        case 'arrayLit':
          return node.items.map((item) => evalExpr(item, env));
        case 'unary': {
          if (node.op === '&' && node.expr.kind === 'var') {
            return node.expr.name; // Symbolic address name for scanf
          }
          const v = evalExpr(node.expr, env);
          if (node.op === '-') return -(Number(v) || 0);
          if (node.op === '+') return Number(v) || 0;
          if (node.op === '!') return !v;
          if (node.op === '~') return ~(Number(v) || 0);
          return v;
        }
        case 'update': {
          const delta = node.op === '++' ? 1 : -1;
          if (node.target.kind === 'var') {
            const oldVal = Number(env.get(node.target.name)) || 0;
            const newVal = oldVal + delta;
            env.set(node.target.name, newVal);
            return node.prefix ? newVal : oldVal;
          }
          if (node.target.kind === 'index') {
            const arr = env.get(node.target.name);
            const idx = Math.trunc(Number(evalExpr(node.target.idx, env)) || 0);
            if (!Array.isArray(arr)) throw new Error(`'${node.target.name}' não é um array.`);
            const oldVal = Number(arr[idx]) || 0;
            const newVal = oldVal + delta;
            arr[idx] = newVal;
            return node.prefix ? newVal : oldVal;
          }
          throw new Error('Alvo inválido para operador ++ / --.');
        }
        case 'assign': {
          const rhs = evalExpr(node.value, env);
          const applyOp = (cur: Val): Val => {
            if (node.op === '=') return rhs;
            if (node.op === '+=' && (typeof cur === 'string' || typeof rhs === 'string')) {
              return String(cur) + String(rhs);
            }
            const a = Number(cur) || 0;
            const b = Number(rhs) || 0;
            if (node.op === '+=') return a + b;
            if (node.op === '-=') return a - b;
            if (node.op === '*=') return a * b;
            if (node.op === '/=') return b === 0 ? 0 : a / b;
            if (node.op === '%=') return b === 0 ? 0 : a % b;
            return rhs;
          };

          if (node.target.kind === 'var') {
            const entry = env.getEntry(node.target.name);
            if (!entry) throw new Error(`Variável não declarada: '${node.target.name}'.`);
            const nextVal = coerceByType(entry.type, applyOp(entry.value));
            env.set(node.target.name, nextVal);
            return nextVal;
          }
          if (node.target.kind === 'index') {
            const arr = env.get(node.target.name);
            const idx = Math.trunc(Number(evalExpr(node.target.idx, env)) || 0);
            if (!Array.isArray(arr)) throw new Error(`'${node.target.name}' não é um array.`);
            const nextVal = applyOp(arr[idx] ?? 0);
            arr[idx] = nextVal;
            return nextVal;
          }
          throw new Error('Alvo de atribuição inválido.');
        }
        case 'ternary':
          return evalExpr(node.cond, env) ? evalExpr(node.thenExpr, env) : evalExpr(node.elseExpr, env);
        case 'binary': {
          if (node.op === '&&') return Boolean(evalExpr(node.left, env) && evalExpr(node.right, env));
          if (node.op === '||') return Boolean(evalExpr(node.left, env) || evalExpr(node.right, env));

          const l = evalExpr(node.left, env);
          const r = evalExpr(node.right, env);
          if (node.op === '+' && (typeof l === 'string' || typeof r === 'string')) {
            return String(l) + String(r);
          }
          switch (node.op) {
            case '+': return (Number(l) || 0) + (Number(r) || 0);
            case '-': return (Number(l) || 0) - (Number(r) || 0);
            case '*': return (Number(l) || 0) * (Number(r) || 0);
            case '/': {
              const denom = Number(r) || 0;
              if (denom === 0) throw new Error('Divisão por zero.');
              return (Number(l) || 0) / denom;
            }
            case '%': {
              const denom = Number(r) || 0;
              if (denom === 0) throw new Error('Módulo por zero.');
              return (Number(l) || 0) % denom;
            }
            case '==': return l === r;
            case '!=': return l !== r;
            case '<': return (l as number) < (r as number);
            case '<=': return (l as number) <= (r as number);
            case '>': return (l as number) > (r as number);
            case '>=': return (l as number) >= (r as number);
            case '<<': return (Number(l) || 0) << (Number(r) || 0);
            case '>>': return (Number(l) || 0) >> (Number(r) || 0);
            case '&': return (Number(l) || 0) & (Number(r) || 0);
            case '|': return (Number(l) || 0) | (Number(r) || 0);
            case '^': return (Number(l) || 0) ^ (Number(r) || 0);
            default: return 0;
          }
        }
        case 'method': {
          const obj = evalExpr(node.target, env);
          const args = node.args.map((a) => evalExpr(a, env));
          if (typeof obj === 'string') {
            if (node.method === 'length' || node.method === 'size') return obj.length;
            if (node.method === 'substr') return obj.substr(Number(args[0]) || 0, args[1] !== undefined ? Number(args[1]) : undefined);
            if (node.method === 'find') return obj.indexOf(String(args[0] ?? ''));
          }
          if (Array.isArray(obj)) {
            if (node.method === 'size' || node.method === 'length') return obj.length;
            if (node.method === 'push_back') {
              obj.push(args[0] ?? 0);
              return obj.length;
            }
          }
          return 0;
        }
        case 'call': {
          if (node.name.startsWith('__cast_')) {
            const targetType = node.name.slice(7);
            return coerceByType(targetType, evalExpr(node.args[0], env));
          }
          const args = node.args.map((a) => evalExpr(a, env));

          // Builtins
          if (node.name === 'printf') {
            const fmt = String(args[0] ?? '');
            stdoutChunks.push(formatPrintf(fmt, args.slice(1)));
            return 0;
          }
          if (node.name === 'puts') {
            stdoutChunks.push(`${String(args[0] ?? '')}\n`);
            return 0;
          }
          if (node.name === 'putchar') {
            stdoutChunks.push(String.fromCharCode(Number(args[0]) || 0));
            return args[0] ?? 0;
          }
          if (node.name === 'scanf') {
            const fmt = String(args[0] ?? '');
            const specs = fmt.match(/%[diufcs]/g) || [];
            let readCount = 0;
            specs.forEach((spec, idx) => {
              const targetRef = args[idx + 1];
              const tok = nextStdinToken();
              if (typeof targetRef === 'string' && tok !== null) {
                const entry = env.getEntry(targetRef);
                if (entry) {
                  const parsed: Val =
                    spec === '%f' ? parseFloat(tok) || 0 : spec === '%s' || spec === '%c' ? tok : parseInt(tok, 10) || 0;
                  env.set(targetRef, coerceByType(entry.type, parsed));
                  readCount++;
                }
              }
            });
            return readCount;
          }
          if (node.name === 'strlen') return String(args[0] ?? '').length;
          if (node.name === 'abs' || node.name === 'fabs') return Math.abs(Number(args[0]) || 0);
          if (node.name === 'sqrt') return Math.sqrt(Number(args[0]) || 0);
          if (node.name === 'pow') return Math.pow(Number(args[0]) || 0, Number(args[1]) || 0);
          if (node.name === 'floor') return Math.floor(Number(args[0]) || 0);
          if (node.name === 'ceil') return Math.ceil(Number(args[0]) || 0);
          if (node.name === 'round') return Math.round(Number(args[0]) || 0);
          if (node.name === 'min') return Math.min(Number(args[0]) || 0, Number(args[1]) || 0);
          if (node.name === 'max') return Math.max(Number(args[0]) || 0, Number(args[1]) || 0);
          if (node.name === 'to_string') return String(args[0] ?? '');
          if (node.name === 'stoi') return parseInt(String(args[0] ?? '0'), 10) || 0;

          const fn = funcMap.get(node.name);
          if (!fn) throw new Error(`Função não definida: '${node.name}'.`);
          return callFunction(fn, args);
        }
      }
    };

    const execStmt = (stmt: StmtNode, env: Env): void => {
      tick();
      switch (stmt.kind) {
        case 'block': {
          const blockEnv = new Env(env);
          for (const s of stmt.body) {
            execStmt(s, blockEnv);
          }
          return;
        }
        case 'varDecl': {
          for (const d of stmt.decls) {
            if (d.arraySize) {
              let arr: Val[] = [];
              if (d.init) {
                const evaluated = evalExpr(d.init, env);
                arr = Array.isArray(evaluated) ? evaluated : [evaluated];
              }
              const explicitSize =
                d.arraySize.kind === 'lit' && d.arraySize.value === -1
                  ? arr.length
                  : Math.max(0, Math.trunc(Number(evalExpr(d.arraySize, env)) || 0));
              while (arr.length < explicitSize) {
                arr.push(stmt.varType.includes('string') ? '' : 0);
              }
              env.define(d.name, stmt.varType, arr);
            } else {
              const initVal = d.init
                ? coerceByType(stmt.varType, evalExpr(d.init, env))
                : stmt.varType.includes('string')
                ? ''
                : stmt.varType.includes('bool')
                ? false
                : 0;
              env.define(d.name, stmt.varType, initVal);
            }
          }
          return;
        }
        case 'expr':
          evalExpr(stmt.expr, env);
          return;
        case 'if':
          if (evalExpr(stmt.cond, env)) execStmt(stmt.thenBranch, env);
          else if (stmt.elseBranch) execStmt(stmt.elseBranch, env);
          return;
        case 'while': {
          if (stmt.doWhile) {
            do {
              try {
                execStmt(stmt.body, env);
              } catch (sig) {
                if (sig instanceof BreakSignal) break;
                if (sig instanceof ContinueSignal) continue;
                throw sig;
              }
            } while (evalExpr(stmt.cond, env));
          } else {
            while (evalExpr(stmt.cond, env)) {
              try {
                execStmt(stmt.body, env);
              } catch (sig) {
                if (sig instanceof BreakSignal) break;
                if (sig instanceof ContinueSignal) continue;
                throw sig;
              }
            }
          }
          return;
        }
        case 'for': {
          const loopEnv = new Env(env);
          if (stmt.init) execStmt(stmt.init, loopEnv);
          while (!stmt.cond || evalExpr(stmt.cond, loopEnv)) {
            try {
              execStmt(stmt.body, loopEnv);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) {
                if (stmt.post) evalExpr(stmt.post, loopEnv);
                continue;
              }
              throw sig;
            }
            if (stmt.post) evalExpr(stmt.post, loopEnv);
          }
          return;
        }
        case 'return':
          throw new ReturnSignal(stmt.expr ? evalExpr(stmt.expr, env) : 0);
        case 'break':
          throw new BreakSignal();
        case 'continue':
          throw new ContinueSignal();
        case 'cout':
          for (const item of stmt.items) {
            stdoutChunks.push(formatForCout(evalExpr(item, env)));
          }
          return;
        case 'cin':
          for (const target of stmt.targets) {
            const tok = nextStdinToken();
            if (tok === null) continue;
            if (target.kind === 'var') {
              const entry = env.getEntry(target.name);
              if (!entry) throw new Error(`Variável não declarada: '${target.name}'.`);
              const parsed: Val = entry.type.includes('string')
                ? tok
                : entry.type.includes('float') || entry.type.includes('double')
                ? parseFloat(tok) || 0
                : entry.type.includes('bool')
                ? tok !== '0' && tok.toLowerCase() !== 'false'
                : parseInt(tok, 10) || 0;
              env.set(target.name, coerceByType(entry.type, parsed));
            }
          }
          return;
      }
    };

    const callFunction = (fn: FuncDef, args: Val[]): Val => {
      const fnEnv = new Env(globalEnv);
      fn.params.forEach((p, idx) => {
        const val = args[idx] ?? 0;
        fnEnv.define(p.name, p.type, p.isArray ? val : coerceByType(p.type, val));
      });
      try {
        execStmt(fn.body, fnEnv);
      } catch (sig) {
        if (sig instanceof ReturnSignal) {
          return coerceByType(fn.returnType, sig.value);
        }
        throw sig;
      }
      return 0;
    };

    for (const g of program.globals) {
      execStmt(g, globalEnv);
    }

    const mainFn = funcMap.get('main');
    if (!mainFn) {
      throw new Error("Função principal 'int main()' não encontrada no arquivo.");
    }

    const exitVal = callFunction(mainFn, []);
    return {
      stdout: stdoutChunks.join(''),
      stderr: '',
      exitCode: typeof exitVal === 'number' ? Math.trunc(exitVal) : 0,
    };
  } catch (err) {
    return {
      stdout: stdoutChunks.join(''),
      stderr: err instanceof Error ? err.message : String(err),
      exitCode: 1,
    };
  }
}
