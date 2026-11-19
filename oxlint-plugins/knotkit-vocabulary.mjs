/**
 * Oxlint rules that enforce the closed vocabulary in `docs/design/vocabulary.md`.
 *
 * The rules live outside `src/` because they are tooling, not a shipped
 * capability; they are wired in through `.oxlintrc.jsonc` and scoped to
 * `**\/src/**` so a test or a benchmark may use a word the public surface may
 * not. Each rule is a mechanical restatement of a rule in that document, and
 * each one names the document in its message so a violation points at the
 * reasoning rather than at the linter.
 *
 * Vocabulary is the cheapest thing to get wrong and the most expensive thing to
 * fix later: a synonym in a published interface doubles the search space for
 * every future caller, and `AGENTS.md` already forbids the spellings banned
 * here. Until this plugin existed, the rule was enforced by review only.
 */

/** Discriminant segments the tree has banned in favour of the spelled-out word. */
const BANNED_KIND_SEGMENTS = [
  'soa',
  'pq',
  'hll',
  'cms',
  'lsh',
  'uf',
  'ds',
  'idx',
  'tbl',
  'arr',
  'csr',
  'adj',
  'mat',
  'coo',
  // TSPLIB edge-weight types: the file format abbreviates, a kind does not.
  'euc2d',
  'geo',
  'att',
  'ceil2d',
  'chisq',
  'lnorm',
  'norm',
  'pois',
  'binom',
  'geom',
  'hyper',
  'unif',
]

/** Verbs and accessors the vocabulary settles on one spelling for. */
const BANNED_MEMBERS = [
  'insert',
  'remove',
  'contains',
  'enqueue',
  'dequeue',
  'getValue',
  'isEmpty',
  'toArray',
  'takeSnapshot',
  'getState',
  'readState',
  'internalState',
  'observe',
  'offer',
  'combine',
  'join',
  'fork',
  'toBytes',
  'marshal',
  'unpack',
  'decreaseKey',
  'increaseKey',
  // A deque names its ends: `pushFront` and `popFront`, never the Array spellings.
  'shift',
  'unshift',
  // Past-tense policy callbacks reuse the membership verbs: `added` and `deleted`.
  'inserted',
  'removed',
  // A bitset spells set algebra with the membership verbs plus `All`, and order statistics with
  // `rank`/`ceiling`/`floor`/`countRange`. `toggle` is reserved for a future member, so only `flip` is banned.
  'unionWith',
  'setUnion',
  'intersect',
  'intersectWith',
  'difference',
  'removeAll',
  'insertRange',
  'flip',
  'select',
  'nextSetBit',
  'successor',
  'predecessor',
  'rangeCardinality',
  // Distribution members use the spelled-out probability and density names.
  'rvs',
  'variate',
  'pmf',
  'pdf',
  'cdf',
  'sf',
  'ppf',
  'isf',
]

// Data-record keys such as `length` and `count` are deliberately not policed: a
// string table row really does have a length and an artifact header really does
// have a count. The vocabulary governs accessors on a contract, not the fields
// of an internal record.

/** The platform error classes a package must wrap in its own package-scoped subclass. */
const BARE_ERRORS = ['Error', 'RangeError', 'TypeError', 'SyntaxError', 'EvalError', 'URIError', 'ReferenceError']

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/
const SCREAMING_SNAKE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/
const PACKAGE_ERROR_BASES = ['InvalidInputError', 'ParseError', 'KnotkitError']

/** The package directory a file belongs to, or `undefined` when it is not under `packages/`. */
function packageDirectoryOf(filename) {
  const matches = [
    ...String(filename)
      .replaceAll('\\', '/')
      .matchAll(/\/packages\/([^/]+)\//g),
  ]

  // The last match is the workspace package, not a `packages/` directory that
  // happens to sit above this checkout in the absolute path.
  return matches.at(-1)?.[1]
}

/**
 * Every top-level `const name = …` in the file, so a rule can follow a closed
 * list to the array literal that holds its values.
 *
 * The canonical pattern declares the literals in a private array and exports a
 * frozen reference to it, so a rule that only reads array literals would see
 * nothing. This is the smallest amount of name resolution that pattern needs.
 */
function collectDeclarations(program) {
  const declarations = new Map()

  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement

    if (declaration?.type !== 'VariableDeclaration') {
      continue
    }

    for (const declarator of declaration.declarations) {
      if (declarator.id?.type === 'Identifier' && declarator.init !== undefined && declarator.init !== null) {
        declarations.set(declarator.id.name, declarator.init)
      }
    }
  }

  return declarations
}

/**
 * The expression an initializer holds, looking through `as const`, parentheses,
 * `Object.freeze(...)`, and one or more named constants.
 */
function unwrapExpression(value, declarations = new Map()) {
  let node = value
  let hops = 0

  while (node !== undefined && node !== null && hops < 8) {
    hops += 1

    if (node.type === 'Identifier' && declarations.has(node.name)) {
      node = declarations.get(node.name)
      continue
    }

    if (
      node.type === 'TSAsExpression' ||
      node.type === 'TSSatisfiesExpression' ||
      node.type === 'TSNonNullExpression' ||
      node.type === 'ParenthesizedExpression'
    ) {
      node = node.expression
      continue
    }

    // `Object.freeze([...])` is how a closed list is frozen at runtime, so the
    // array inside it is the list the rules must read.
    if (
      node.type === 'CallExpression' &&
      node.callee?.type === 'MemberExpression' &&
      node.callee.object?.name === 'Object' &&
      node.callee.property?.name === 'freeze'
    ) {
      node = node.arguments?.[0]
      continue
    }

    break
  }

  return node
}

/** The string a literal initializer declares, looking through `as const` and parentheses. */
function declaredString(value) {
  let node = value

  while (
    node !== undefined &&
    node !== null &&
    (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression' || node.type === 'ParenthesizedExpression')
  ) {
    node = node.expression
  }

  return node?.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined
}

function propertyNameOf(node) {
  const key = node.key

  if (key === undefined || key === null) {
    return undefined
  }
  if (key.type === 'Identifier') {
    return key.name
  }
  if (key.type === 'Literal') {
    return typeof key.value === 'string' ? key.value : undefined
  }

  return undefined
}

/**
 * `kind` values are lowercase kebab-case, spelled out, and name the axis that
 * discriminates the implementations.
 */
const kindSpelling = {
  meta: {
    type: 'problem',
    docs: {
      description: 'A `kind` is lowercase kebab-case and spelled out, with no abbreviation (AGENTS.md, vocabulary.md).',
    },
    schema: [],
    messages: {
      spelling: 'kind "{{value}}" is not lowercase kebab-case; see docs/design/vocabulary.md',
      abbreviation:
        'kind "{{value}}" abbreviates "{{segment}}"; spell the axis out, as in struct-of-arrays instead of soa',
    },
  },
  create(context) {
    let declarations = new Map()

    function checkLiteral(value, node) {
      if (typeof value !== 'string') {
        return
      }

      if (!KEBAB.test(value)) {
        context.report({ node, messageId: 'spelling', data: { value } })
        return
      }

      for (const segment of value.split('-')) {
        if (BANNED_KIND_SEGMENTS.includes(segment)) {
          context.report({ node, messageId: 'abbreviation', data: { value, segment } })
        }
      }
    }

    return {
      Program(node) {
        declarations = collectDeclarations(node)
      },
      Property(node) {
        if (propertyNameOf(node) !== 'kind') {
          return
        }

        checkLiteral(node.value?.value, node.value ?? node)
      },
      VariableDeclarator(node) {
        const name = node.id?.type === 'Identifier' ? node.id.name : undefined

        if (name === undefined || !name.endsWith('_KINDS')) {
          return
        }

        const init = unwrapExpression(node.init, declarations)

        if (init?.type !== 'ArrayExpression') {
          return
        }

        for (const element of init.elements) {
          if (element?.type === 'Literal') {
            checkLiteral(element.value, element)
          }
        }
      },
    }
  },
}

/**
 * One verb per operation. A synonym in a public surface doubles the search space
 * for every future caller, so the banned spellings fail here rather than in
 * review.
 */
const bannedMember = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Public members use the settled verb for their operation; see the verb table in vocabulary.md.',
    },
    schema: [],
    messages: {
      banned: '"{{name}}" is not the settled spelling; see the verb table in docs/design/vocabulary.md',
    },
  },
  create(context) {
    function check(node) {
      const name = propertyNameOf(node)

      if (name !== undefined && BANNED_MEMBERS.includes(name)) {
        context.report({ node, messageId: 'banned', data: { name } })
      }
    }

    return {
      Property: check,
      PropertyDefinition: check,
      MethodDefinition: check,
      TSPropertySignature: check,
      TSMethodSignature: check,
    }
  },
}

/** Every throw is a package-scoped `@knotkit/errors` subclass, never a bare platform error. */
const noBareError = {
  meta: {
    type: 'problem',
    docs: {
      description: 'A throw from src/ carries a package-scoped KnotkitError subclass and a code from its closed list.',
    },
    schema: [],
    messages: {
      bare: 'throw a package-scoped KnotkitError subclass instead of a bare {{name}}; see AGENTS.md',
    },
  },
  create(context) {
    return {
      ThrowStatement(node) {
        const argument = node.argument

        // `throw Error('x')` and `throw new Error('x')` are the same throw; both
        // are the bare platform error this rule refuses.
        if (argument?.type !== 'NewExpression' && argument?.type !== 'CallExpression') {
          return
        }

        const name = argument.callee?.type === 'Identifier' ? argument.callee.name : undefined

        if (name !== undefined && BARE_ERRORS.includes(name)) {
          context.report({ node, messageId: 'bare', data: { name } })
        }
      },
    }
  },
}

/**
 * A package's error classes are prefixed with the package name, not the
 * structure it ships, and they declare `packageName` for that package.
 */
const packageErrorName = {
  meta: {
    type: 'problem',
    docs: {
      description: 'An error class is prefixed with its package and declares `packageName` for that package.',
    },
    schema: [],
    messages: {
      missing: 'a Knotkit error class must declare `packageName` matching its package directory',
      mismatch: 'packageName "{{value}}" does not match this file\'s package ({{expected}})',
      name: 'error class "{{name}}" must start with the package name; see AGENTS.md',
    },
  },
  create(context) {
    const directory = packageDirectoryOf(context.filename ?? '')
    const expected = directory === undefined ? undefined : `@knotkit/${directory}`

    return {
      ClassBody(node) {
        const className = node.parent?.id?.name
        if (typeof className !== 'string' || !className.endsWith('Error')) {
          return
        }

        // An abstract base states the contract its subclasses realize; the
        // subclasses are what carry a package name.
        if (node.parent?.abstract === true) {
          return
        }

        const superName = node.parent?.superClass?.type === 'Identifier' ? node.parent.superClass.name : undefined
        const extendsKnotkit = superName !== undefined && PACKAGE_ERROR_BASES.includes(superName)

        const declaration = node.body.find(
          (member) => member.type === 'PropertyDefinition' && propertyNameOf(member) === 'packageName',
        )
        const value = declaredString(declaration?.value)

        if (!extendsKnotkit) {
          return
        }

        if (declaration === undefined) {
          context.report({ node, messageId: 'missing' })
          return
        }

        if (expected !== undefined && value !== expected) {
          context.report({ node: declaration, messageId: 'mismatch', data: { value: String(value), expected } })
        }

        if (directory !== undefined) {
          const prefix = directory
            .split('-')
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join('')

          if (!className.startsWith(prefix)) {
            context.report({ node, messageId: 'name', data: { name: className } })
          }
        }
      },
    }
  },
}

/** Error codes are SCREAMING_SNAKE_CASE and name the violated rule, not the symptom. */
const errorCodeSpelling = {
  meta: {
    type: 'problem',
    docs: { description: 'Error codes are SCREAMING_SNAKE_CASE and name the rule, not the symptom.' },
    schema: [],
    messages: { spelling: 'error code "{{value}}" is not SCREAMING_SNAKE_CASE; see docs/design/vocabulary.md' },
  },
  create(context) {
    let declarations = new Map()

    return {
      Program(node) {
        declarations = collectDeclarations(node)
      },
      VariableDeclarator(node) {
        const name = node.id?.type === 'Identifier' ? node.id.name : undefined

        if (name === undefined || !name.endsWith('_ERROR_CODES')) {
          return
        }

        const init = unwrapExpression(node.init, declarations)

        if (init?.type !== 'ArrayExpression') {
          return
        }

        for (const element of init.elements) {
          if (
            element?.type === 'Literal' &&
            typeof element.value === 'string' &&
            !SCREAMING_SNAKE.test(element.value)
          ) {
            context.report({ node: element, messageId: 'spelling', data: { value: element.value } })
          }
        }
      },
    }
  },
}

/** A branded scalar's constructor object spells the checked conversion `make`. */
const scalarConstructor = {
  meta: {
    type: 'problem',
    docs: { description: 'Use Domain.make for constructing a branded primitive (vocabulary.md).' },
    schema: [],
    messages: { spelling: 'Expose the scalar constructor as {{name}}.make; see docs/design/vocabulary.md' },
  },
  create(context) {
    let declarations
    return {
      Program(node) {
        declarations = collectDeclarations(node)
      },
      'ExportNamedDeclaration > TSTypeAliasDeclaration'(node) {
        const type = node.typeAnnotation
        if (
          type.type !== 'TSIntersectionType' ||
          !type.types.some((part) => ['TSNumberKeyword', 'TSStringKeyword', 'TSBigIntKeyword'].includes(part.type)) ||
          !type.types.some(
            (part) =>
              part.type === 'TSTypeLiteral' &&
              part.members.some(
                (member) => member.type === 'TSPropertySignature' && member.readonly && member.computed,
              ),
          )
        ) {
          return
        }

        const name = node.id.name
        const object = unwrapExpression(declarations.get(name), declarations)
        if (
          object?.type === 'ObjectExpression' &&
          object.properties.every(
            (prop) => prop.type === 'Property' && !prop.computed && propertyNameOf(prop) !== 'make',
          )
        ) {
          context.report({ node: object, messageId: 'spelling', data: { name } })
        }
      },
    }
  },
}

export default {
  meta: { name: 'knotkit' },
  rules: {
    'kind-spelling': kindSpelling,
    'scalar-constructor': scalarConstructor,
    'banned-member': bannedMember,
    'no-bare-error': noBareError,
    'package-error-name': packageErrorName,
    'error-code-spelling': errorCodeSpelling,
  },
}
