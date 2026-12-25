function isAsyncFunction(node) {
  return (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') && node.async;
}

const noAsyncIife = {
  meta: {
    type: 'suggestion',
    messages: {
      asyncIife:
        'Async IIFE: move this body into a named async function and call it directly (`async function save() {...}; save();`).',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        let callee = node.callee;
        while (callee.type === 'ParenthesizedExpression') callee = callee.expression;
        if (isAsyncFunction(callee)) context.report({ node, messageId: 'asyncIife' });
      },
    };
  },
};

function hasWithoutMotionTheme(openingElement) {
  if (openingElement.name?.type !== 'JSXIdentifier' || openingElement.name.name !== 'ConfigProvider') return false;
  const themeAttr = openingElement.attributes.find(
    (attr) => attr.type === 'JSXAttribute' && attr.name?.name === 'theme',
  );
  if (!themeAttr || themeAttr.value?.type !== 'JSXExpressionContainer') return false;
  const expr = themeAttr.value.expression;
  if (expr.type === 'Identifier' && expr.name === 'withoutMotion') return true;
  if (expr.type !== 'ObjectExpression') return false;
  const tokenProp = expr.properties.find(
    (prop) => prop.type === 'Property' && prop.key?.name === 'token' && prop.value?.type === 'ObjectExpression',
  );
  return Boolean(
    tokenProp?.value.properties.some(
      (prop) =>
        prop.type === 'Property' &&
        prop.key?.name === 'motion' &&
        prop.value?.type === 'Literal' &&
        prop.value.value === false,
    ),
  );
}

const loadingButtonWithoutMotion = {
  meta: {
    type: 'problem',
    messages: {
      missingWithoutMotion:
        'Loading button: wrap <Button loading={...}> in <ConfigProvider theme={withoutMotion}> so fast rejections do not freeze the spinner.',
    },
  },
  create(context) {
    const safeProviders = new Set();
    let motionSafeDepth = 0;
    return {
      JSXElement(node) {
        if (hasWithoutMotionTheme(node.openingElement)) {
          safeProviders.add(node);
          motionSafeDepth += 1;
        }
      },
      'JSXElement:exit'(node) {
        if (safeProviders.has(node)) {
          motionSafeDepth -= 1;
        }
      },
      JSXOpeningElement(node) {
        if (node.name?.type !== 'JSXIdentifier' || node.name.name !== 'Button') return;
        const hasLoading = node.attributes.some(
          (attr) => attr.type === 'JSXAttribute' && attr.name?.name === 'loading',
        );
        if (hasLoading && motionSafeDepth === 0) {
          context.report({ node, messageId: 'missingWithoutMotion' });
        }
      },
    };
  },
};

function isRawOrSequelizeType(expr) {
  if (!expr) return false;
  if (expr.type === 'Literal' && typeof expr.value === 'string') return true;
  if (expr.type === 'MemberExpression' && expr.object?.type === 'Identifier' && expr.object.name === 'Sequelize') {
    return true;
  }
  return false;
}

const migrationDatatypes = {
  meta: {
    type: 'problem',
    messages: {
      useDataTypes:
        'Migration column type: import and pass `DataTypes.<TYPE>` rather than a raw string or `Sequelize.<TYPE>`.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee?.type !== 'MemberExpression' || node.callee.property?.type !== 'Identifier') return;
        const method = node.callee.property.name;
        if (method !== 'addColumn' && method !== 'changeColumn') return;
        const spec = node.arguments[2];
        if (!spec) return;
        if (isRawOrSequelizeType(spec)) {
          context.report({ node: spec, messageId: 'useDataTypes' });
          return;
        }
        if (spec.type === 'ObjectExpression') {
          const typeProp = spec.properties.find(
            (prop) =>
              prop.type === 'Property' &&
              ((prop.key?.type === 'Identifier' && prop.key.name === 'type') ||
                (prop.key?.type === 'Literal' && prop.key.value === 'type')),
          );
          if (typeProp && isRawOrSequelizeType(typeProp.value)) {
            context.report({ node: typeProp.value, messageId: 'useDataTypes' });
          }
        }
      },
    };
  },
};

const noValueFormilyImport = {
  meta: {
    type: 'problem',
    messages: {
      typeOnlyFormily: 'client-v2 must not import runtime values from @formily/*; use `import type` only.',
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        const source = node.source?.value;
        if (typeof source !== 'string' || (source !== '@formily' && !source.startsWith('@formily/'))) return;
        if (node.importKind === 'type') return;
        if (node.specifiers.length > 0 && node.specifiers.every((spec) => spec.importKind === 'type')) return;
        context.report({ node, messageId: 'typeOnlyFormily' });
      },
    };
  },
};

function unwrapExpression(expr) {
  let current = expr;
  while (
    current &&
    (current.type === 'ParenthesizedExpression' ||
      current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression')
  ) {
    current = current.expression;
  }
  return current;
}

const noInlineStyleObject = {
  meta: {
    type: 'problem',
    messages: {
      inlineStyleObject:
        'Inline style object: move styles to CSS classes in src/demo/styles.css instead of passing style={{ ... }}.',
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name?.type !== 'JSXIdentifier' || node.name.name !== 'style') return;
        if (node.value?.type !== 'JSXExpressionContainer') return;
        const expr = unwrapExpression(node.value.expression);
        if (expr?.type === 'ObjectExpression') {
          context.report({ node, messageId: 'inlineStyleObject' });
        }
      },
    };
  },
};

const maxFileLines = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: {
          max: { type: 'integer', minimum: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      tooManyLines:
        'File has {{actual}} lines (limit {{max}}). Split into smaller modules instead of growing this file.',
    },
  },
  create(context) {
    const max = context.options[0]?.max ?? 400;
    return {
      Program() {
        const lines = context.sourceCode.lines;
        const lineCount = lines.length > 0 && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
        if (lineCount <= max) return;
        for (let line = max + 1; line <= lineCount; line++) {
          const lineText = lines[line - 1] ?? '';
          context.report({
            loc: {
              start: { line, column: 0 },
              end: { line, column: lineText.length },
            },
            messageId: 'tooManyLines',
            data: { actual: String(lineCount), max: String(max) },
          });
        }
      },
    };
  },
};

export default {
  meta: { name: 'fenbase' },
  rules: {
    'no-async-iife': noAsyncIife,
    'loading-button-without-motion': loadingButtonWithoutMotion,
    'migration-datatypes': migrationDatatypes,
    'no-value-formily-import': noValueFormilyImport,
    'no-inline-style-object': noInlineStyleObject,
    'max-file-lines': maxFileLines,
  },
};
