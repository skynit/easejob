import type { FieldSemanticHint, FormFieldSnapshot, FormSnapshot } from '../types';

type SemanticRule = {
  semantic: string;
  patterns: RegExp[];
};

const RULES: SemanticRule[] = [
  { semantic: 'basics.fullName', patterns: [/姓名/, /名字/, /真实姓名/, /full\s*name/i, /^name$/i] },
  { semantic: 'basics.email', patterns: [/邮箱/, /电子邮件/, /email/i, /e-mail/i] },
  { semantic: 'basics.phone', patterns: [/手机/, /电话/, /联系方式/, /mobile/i, /phone/i, /tel/i] },
  { semantic: 'basics.location', patterns: [/所在地/, /现居地/, /当前城市/, /居住地/, /address/i, /location/i] },
  { semantic: 'target.locations', patterns: [/期望城市/, /意向城市/, /工作城市/, /投递城市/, /preferred\s*location/i] },
  { semantic: 'target.roles', patterns: [/期望职位/, /意向岗位/, /目标岗位/, /desired\s*role/i] },
  { semantic: 'target.salaryExpectation', patterns: [/期望薪资/, /薪资要求/, /salary/i, /compensation/i] },
  { semantic: 'target.availability', patterns: [/到岗/, /入职时间/, /可入职/, /availability/i, /start\s*date/i] },
  { semantic: 'target.workAuthorization', patterns: [/签证/, /工签/, /工作许可/, /赞助/, /visa/i, /sponsor/i, /authorization/i] },
  { semantic: 'education.school', patterns: [/毕业院校/, /学校/, /院校/, /大学/, /university/i, /school/i, /college/i] },
  { semantic: 'education.degree', patterns: [/学历/, /学位/, /degree/i, /education\s*level/i] },
  { semantic: 'education.major', patterns: [/专业/, /major/i] },
  { semantic: 'education.startDate', patterns: [/入学/, /开始时间/, /开始日期/, /start/i] },
  { semantic: 'education.endDate', patterns: [/毕业时间/, /毕业日期/, /结束时间/, /结束日期/, /end/i] },
  { semantic: 'work.company', patterns: [/公司名称/, /实习公司/, /工作单位/, /雇主/, /company/i, /employer/i] },
  { semantic: 'work.title', patterns: [/职位名称/, /岗位名称/, /担任职位/, /实习岗位/, /title/i, /position/i] },
  { semantic: 'work.startDate', patterns: [/开始时间/, /开始日期/, /start/i] },
  { semantic: 'work.endDate', patterns: [/结束时间/, /结束日期/, /end/i] },
  { semantic: 'work.current', patterns: [/至今/, /目前/, /当前/, /present/i, /current/i] },
  { semantic: 'work.description', patterns: [/工作描述/, /职责描述/, /实习内容/, /工作内容/, /description/i, /responsibilities/i] },
  { semantic: 'projects.name', patterns: [/项目名称/, /项目/, /project/i] },
  { semantic: 'projects.description', patterns: [/项目描述/, /项目内容/, /project\s*description/i] },
  { semantic: 'skills', patterns: [/技能/, /技术栈/, /skill/i] },
  { semantic: 'links.linkedin', patterns: [/linkedin/i, /领英/] },
  { semantic: 'links.github', patterns: [/github/i, /git\s*hub/i] },
  { semantic: 'links.portfolio', patterns: [/作品集/, /个人网站/, /portfolio/i, /homepage/i, /website/i] },
  { semantic: 'manualFileUpload', patterns: [/简历附件/, /上传简历/, /附件/, /resume/i, /cv/i, /upload/i] },
  { semantic: 'roleSpecificAnswer', patterns: [/为什么/, /动机/, /自我评价/, /优势/, /why/i, /motivation/i] },
];

export function inferFieldSemanticHints(field: FormFieldSnapshot): FieldSemanticHint[] {
  const text = fieldSemanticText(field);
  const hints = RULES.flatMap((rule) => {
    const matched = rule.patterns.find((pattern) => pattern.test(text));
    if (!matched) return [];
    return [{
      fieldId: field.id,
      semantic: disambiguateDateSemantic(rule.semantic, text),
      confidence: confidenceFor(field, rule.semantic),
      reason: `Matched alias ${matched.toString()}`,
    }];
  });
  return dedupeHints(hints).slice(0, 4);
}

export function attachSemanticHints(snapshot: FormSnapshot): FormSnapshot {
  return {
    ...snapshot,
    fields: snapshot.fields.map((field) => ({
      ...field,
      semanticHints: inferFieldSemanticHints(field),
    })),
  };
}

export function fieldSemanticText(field: FormFieldSnapshot): string {
  return [
    field.label,
    field.ariaLabel,
    field.placeholder,
    field.name,
    field.inputType,
    field.nearbyText,
    field.options.map((option) => `${option.label} ${option.value}`).join(' '),
  ].filter(Boolean).join(' | ').toLowerCase();
}

function disambiguateDateSemantic(semantic: string, text: string): string {
  if (!/(startDate|endDate)$/.test(semantic)) return semantic;
  if (/(教育|学校|院校|大学|入学|毕业|education|school|university|college)/i.test(text)) {
    return semantic.replace(/^work\./, 'education.');
  }
  if (/(实习|工作|公司|职位|work|company|employer|position)/i.test(text)) {
    return semantic.replace(/^education\./, 'work.');
  }
  return semantic;
}

function confidenceFor(field: FormFieldSnapshot, semantic: string): number {
  let confidence = field.label || field.ariaLabel ? 0.86 : 0.74;
  if (field.required) confidence += 0.02;
  if (field.options.length > 0 && /(degree|authorization|current|locations)/.test(semantic)) confidence += 0.04;
  return Math.min(0.96, confidence);
}

function dedupeHints(hints: FieldSemanticHint[]): FieldSemanticHint[] {
  const bySemantic = new Map<string, FieldSemanticHint>();
  for (const hint of hints) {
    const existing = bySemantic.get(hint.semantic);
    if (!existing || hint.confidence > existing.confidence) bySemantic.set(hint.semantic, hint);
  }
  return [...bySemantic.values()].sort((a, b) => b.confidence - a.confidence);
}
