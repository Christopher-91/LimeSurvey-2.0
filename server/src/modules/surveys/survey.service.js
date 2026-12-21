import { prisma } from '../../config/db.js';

function parseOptionalDate(val, fieldLabel = 'Date') {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) {
    const err = new Error(`Invalid ${fieldLabel} timestamp provided.`);
    err.statusCode = 400;
    throw err;
  }
  return d;
}

function parseOptionalMaxResponses(val) {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const parsed = parseInt(val, 10);
  if (Number.isNaN(parsed) || parsed < 1) {
    const err = new Error('Max responses cap must be a whole number of at least 1.');
    err.statusCode = 400;
    throw err;
  }
  return parsed;
}

export class SurveyService {
  static evaluateSurveySchedule(survey, currentResponsesCount = null) {
    if (!survey || survey.deletedAt) {
      return {
        status: 'closed',
        isOpen: false,
        reason: 'not_found',
        message: 'This survey could not be found.',
      };
    }

    const now = new Date();
    const startDate = survey.startDate ? new Date(survey.startDate) : null;
    const expires = survey.expires ? new Date(survey.expires) : null;
    const maxResponses = survey.maxResponses ?? null;

    if (!survey.active) {
      if (maxResponses !== null && currentResponsesCount !== null && currentResponsesCount >= maxResponses) {
        return {
          status: 'quota_reached',
          isOpen: false,
          reason: 'quota_reached',
          message: `This survey has reached its maximum response quota (${maxResponses}) and is now closed.`,
          startDate: survey.startDate,
          expires: survey.expires,
          maxResponses,
          responseCount: currentResponsesCount,
        };
      }
      if (expires && now > expires) {
        return {
          status: 'expired',
          isOpen: false,
          reason: 'expired',
          message: `This survey closed on ${expires.toLocaleString()}.`,
          startDate: survey.startDate,
          expires: survey.expires,
          maxResponses,
          responseCount: currentResponsesCount,
        };
      }
      return {
        status: 'closed',
        isOpen: false,
        reason: 'inactive',
        message: 'This survey is currently closed or inactive.',
        startDate: survey.startDate,
        expires: survey.expires,
        maxResponses,
        responseCount: currentResponsesCount,
      };
    }

    if (startDate && now < startDate) {
      return {
        status: 'scheduled',
        isOpen: false,
        reason: 'not_started',
        message: `This survey is scheduled to open on ${startDate.toLocaleString()}.`,
        startDate: survey.startDate,
        expires: survey.expires,
        maxResponses,
        responseCount: currentResponsesCount,
      };
    }

    if (expires && now > expires) {
      return {
        status: 'expired',
        isOpen: false,
        reason: 'expired',
        message: `This survey closed on ${expires.toLocaleString()}.`,
        startDate: survey.startDate,
        expires: survey.expires,
        maxResponses,
        responseCount: currentResponsesCount,
      };
    }

    if (maxResponses !== null && currentResponsesCount !== null && currentResponsesCount >= maxResponses) {
      return {
        status: 'quota_reached',
        isOpen: false,
        reason: 'quota_reached',
        message: `This survey has reached its maximum response quota (${maxResponses}) and is now closed.`,
        startDate: survey.startDate,
        expires: survey.expires,
        maxResponses,
        responseCount: currentResponsesCount,
      };
    }

    return {
      status: 'active',
      isOpen: true,
      reason: null,
      message: 'Survey is open.',
      startDate: survey.startDate,
      expires: survey.expires,
      maxResponses,
      responseCount: currentResponsesCount,
    };
  }

  static async listPublic() {
    const surveys = await prisma.survey.findMany({
      where: {
        active: true,
        deletedAt: null,
      },
      select: {
        id: true,
        title: true,
        description: true,
        welcomeMessage: true,
        expires: true,
        startDate: true,
        maxResponses: true,
        active: true,
        zeroKnowledgeEnabled: true,
        createdAt: true,
        _count: {
          select: { questions: true, responses: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const now = new Date();
    const toAutoCloseIds = [];
    const visible = [];

    for (const s of surveys) {
      const respCount = s._count?.responses || 0;
      const isExpired = s.expires && now > new Date(s.expires);
      const isQuotaFull = s.maxResponses !== null && s.maxResponses !== undefined && respCount >= s.maxResponses;

      if (isExpired || isQuotaFull) {
        toAutoCloseIds.push(s.id);
        continue;
      }

      const isScheduled = Boolean(s.startDate && now < new Date(s.startDate));
      visible.push({
        ...s,
        scheduleStatus: isScheduled ? 'scheduled' : 'active',
      });
    }

    if (toAutoCloseIds.length > 0) {
      await prisma.survey.updateMany({
        where: { id: { in: toAutoCloseIds } },
        data: { active: false },
      });
    }

    return visible;
  }

  static async listAdmin() {
    return prisma.survey.findMany({
      where: { deletedAt: null },
      include: {
        _count: {
          select: {
            questions: true,
            responses: true,
            voters: true,
          },
        },
        owner: {
          select: {
            id: true,
            username: true,
            fullName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  static async getById(id, includeAdminData = false) {
    const survey = await prisma.survey.findFirst({
      where: { id: parseInt(id, 10), deletedAt: null },
      include: {
        groups: {
          orderBy: { sortOrder: 'asc' },
          include: {
            questions: {
              where: { deletedAt: null },
              orderBy: { sortOrder: 'asc' },
              include: {
                options: {
                  orderBy: { sortOrder: 'asc' },
                },
              },
            },
          },
        },
        questions: {
          where: { groupId: null, deletedAt: null },
          orderBy: { sortOrder: 'asc' },
          include: {
            options: {
              orderBy: { sortOrder: 'asc' },
            },
          },
        },
        _count: includeAdminData
          ? {
              select: {
                responses: true,
                voters: true,
                questions: true,
              },
            }
          : undefined,
      },
    });

    if (!survey) {
      const error = new Error('Survey not found');
      error.statusCode = 404;
      throw error;
    }

    return survey;
  }

  static async create(data, ownerId) {
    const {
      title,
      description,
      welcomeMessage,
      welcome_message,
      endMessage,
      end_message,
      active,
      is_active,
      format,
      questions = [],
    } = data;

    const zkEnabled = Boolean(
      data.zero_knowledge_enabled ?? data.zeroKnowledgeEnabled ?? false
    );
    const surveyActive = Boolean(active ?? is_active ?? false);
    const finalWelcome = welcomeMessage || welcome_message || '';
    const finalEnd = endMessage || end_message || '';

    const parsedStartDate = parseOptionalDate(data.startDate ?? data.start_date, 'Open') ?? null;
    const parsedExpires = parseOptionalDate(data.expires ?? data.endDate ?? data.end_date, 'Close') ?? null;
    const parsedMaxResponses = parseOptionalMaxResponses(data.maxResponses ?? data.max_responses) ?? null;

    if (parsedStartDate && parsedExpires && parsedExpires <= parsedStartDate) {
      const err = new Error('Close timestamp must be after the Open timestamp.');
      err.statusCode = 400;
      throw err;
    }

    return prisma.$transaction(async (tx) => {
      const survey = await tx.survey.create({
        data: {
          title,
          description: description || '',
          welcomeMessage: finalWelcome,
          endMessage: finalEnd,
          active: surveyActive,
          format: format || 'all_in_one',
          zeroKnowledgeEnabled: zkEnabled,
          startDate: parsedStartDate,
          expires: parsedExpires,
          maxResponses: parsedMaxResponses,
          settings: data.settings !== undefined ? data.settings : null,
          ownerId: ownerId || null,
          groups: {
            create: [
              {
                name: 'Default Question Group',
                description: 'Primary group for survey questions',
                sortOrder: 1,
              },
            ],
          },
        },
        include: {
          groups: true,
        },
      });

      const defaultGroupId = survey.groups[0]?.id || null;

      if (Array.isArray(questions) && questions.length > 0) {
        const seenCodes = new Set();
        for (let i = 0; i < questions.length; i++) {
          const q = questions[i];
          let qCode = q.code ? q.code.trim() : `Q${i + 1}`;
          if (seenCodes.has(qCode)) {
            qCode = `${qCode}_${i + 1}`;
          }
          seenCodes.add(qCode);

          const qText = q.text ? q.text.trim() : `Question ${i + 1}`;
          const qType = q.type || 'single_choice';
          const isMandatory = Boolean(q.mandatory);
          const order = q.sortOrder || i + 1;
          const helpText = q.helpText || '';
          const settings = q.settings || null;

          let optionsCreate = undefined;
          if (Array.isArray(q.options) && q.options.length > 0) {
            const seenOptCodes = new Set();
            optionsCreate = {
              create: q.options.map((opt, optIdx) => {
                const rawCode = opt.code || `AO${optIdx + 1}`;
                let optCode = rawCode;
                if (seenOptCodes.has(optCode)) {
                  optCode = `${rawCode}_${optIdx + 1}`;
                }
                seenOptCodes.add(optCode);
                return {
                  code: optCode,
                  text: typeof opt === 'string' ? opt : (opt.text || `Option ${optIdx + 1}`),
                  sortOrder: opt.sortOrder || optIdx + 1,
                  assessmentValue: opt.assessmentValue || 0,
                };
              }),
            };
          }

          await tx.question.create({
            data: {
              surveyId: survey.id,
              groupId: defaultGroupId,
              code: qCode,
              text: qText,
              helpText,
              type: qType,
              mandatory: isMandatory,
              sortOrder: order,
              settings,
              options: optionsCreate,
            },
          });
        }
      }

      return tx.survey.findUnique({
        where: { id: survey.id },
        include: {
          groups: {
            include: {
              questions: {
                where: { deletedAt: null },
                orderBy: { sortOrder: 'asc' },
                include: {
                  options: {
                    orderBy: { sortOrder: 'asc' },
                  },
                },
              },
            },
          },
          questions: {
            where: { groupId: null, deletedAt: null },
            orderBy: { sortOrder: 'asc' },
            include: {
              options: {
                orderBy: { sortOrder: 'asc' },
              },
            },
          },
        },
      });
    });
  }

  static async update(id, data) {
    const surveyId = parseInt(id, 10);
    const updateData = { ...data };

    if ('zero_knowledge_enabled' in updateData) {
      updateData.zeroKnowledgeEnabled = Boolean(updateData.zero_knowledge_enabled);
      delete updateData.zero_knowledge_enabled;
    }
    if ('is_active' in updateData) {
      updateData.active = Boolean(updateData.is_active);
      delete updateData.is_active;
    }
    if ('welcome_message' in updateData) {
      updateData.welcomeMessage = updateData.welcome_message;
      delete updateData.welcome_message;
    }
    if ('end_message' in updateData) {
      updateData.endMessage = updateData.end_message;
      delete updateData.end_message;
    }
    if ('startDate' in updateData || 'start_date' in updateData) {
      updateData.startDate = parseOptionalDate(updateData.startDate ?? updateData.start_date, 'Open');
      delete updateData.start_date;
    }
    if ('expires' in updateData || 'endDate' in updateData || 'end_date' in updateData) {
      updateData.expires = parseOptionalDate(updateData.expires ?? updateData.endDate ?? updateData.end_date, 'Close');
      delete updateData.endDate;
      delete updateData.end_date;
    }
    if ('maxResponses' in updateData || 'max_responses' in updateData) {
      updateData.maxResponses = parseOptionalMaxResponses(updateData.maxResponses ?? updateData.max_responses);
      delete updateData.max_responses;
    }

    if (updateData.startDate && updateData.expires && updateData.expires <= updateData.startDate) {
      const err = new Error('Close timestamp must be after the Open timestamp.');
      err.statusCode = 400;
      throw err;
    }

    const questions = updateData.questions;
    delete updateData.questions;

    return prisma.$transaction(async (tx) => {
      const updatedSurvey = await tx.survey.update({
        where: { id: surveyId },
        data: updateData,
        include: { groups: true },
      });

      if (Array.isArray(questions)) {
        const defaultGroupId = updatedSurvey.groups[0]?.id || null;

        const existingQuestions = await tx.question.findMany({
          where: { surveyId, deletedAt: null },
        });
        const existingIds = existingQuestions.map((q) => q.id);
        const incomingIds = questions
          .filter((q) => q.id && !String(q.id).startsWith('temp-'))
          .map((q) => parseInt(q.id, 10));

        const toDeleteIds = existingIds.filter((eid) => !incomingIds.includes(eid));
        if (toDeleteIds.length > 0) {
          await tx.question.updateMany({
            where: { id: { in: toDeleteIds } },
            data: { deletedAt: new Date() },
          });
        }

        const seenCodes = new Set();
        for (let i = 0; i < questions.length; i++) {
          const q = questions[i];
          let qCode = q.code ? q.code.trim() : `Q${i + 1}`;
          if (seenCodes.has(qCode)) {
            qCode = `${qCode}_${i + 1}`;
          }
          seenCodes.add(qCode);

          const qText = q.text ? q.text.trim() : `Question ${i + 1}`;
          const qType = q.type || 'single_choice';
          const isMandatory = Boolean(q.mandatory);
          const order = i + 1;
          const helpText = q.helpText || '';
          const settings = q.settings || null;

          const optionsList = Array.isArray(q.options)
            ? q.options.map((opt, optIdx) => {
                const rawCode = opt.code || `AO${optIdx + 1}`;
                return {
                  code: rawCode,
                  text: typeof opt === 'string' ? opt : (opt.text || `Option ${optIdx + 1}`),
                  sortOrder: opt.sortOrder || optIdx + 1,
                  assessmentValue: opt.assessmentValue || 0,
                };
              })
            : [];

          const hasRealId = q.id && !String(q.id).startsWith('temp-') && existingIds.includes(parseInt(q.id, 10));

          if (hasRealId) {
            const qId = parseInt(q.id, 10);
            await tx.question.update({
              where: { id: qId },
              data: {
                code: qCode,
                text: qText,
                helpText,
                type: qType,
                mandatory: isMandatory,
                sortOrder: order,
                settings,
              },
            });

            await tx.answerOption.deleteMany({ where: { questionId: qId } });
            if (optionsList.length > 0) {
              await tx.answerOption.createMany({
                data: optionsList.map((opt) => ({
                  ...opt,
                  questionId: qId,
                })),
              });
            }
          } else {
            await tx.question.create({
              data: {
                surveyId,
                groupId: defaultGroupId,
                code: qCode,
                text: qText,
                helpText,
                type: qType,
                mandatory: isMandatory,
                sortOrder: order,
                settings,
                options: optionsList.length > 0
                  ? {
                      create: optionsList,
                    }
                  : undefined,
              },
            });
          }
        }
      }

      return tx.survey.findUnique({
        where: { id: surveyId },
        include: {
          groups: {
            include: {
              questions: {
                where: { deletedAt: null },
                orderBy: { sortOrder: 'asc' },
                include: {
                  options: {
                    orderBy: { sortOrder: 'asc' },
                  },
                },
              },
            },
          },
          questions: {
            where: { groupId: null, deletedAt: null },
            orderBy: { sortOrder: 'asc' },
            include: {
              options: {
                orderBy: { sortOrder: 'asc' },
              },
            },
          },
        },
      });
    });
  }

  static async toggleActive(id) {
    const surveyId = parseInt(id, 10);
    const existing = await prisma.survey.findUnique({ where: { id: surveyId } });
    if (!existing) {
      const error = new Error('Survey not found');
      error.statusCode = 404;
      throw error;
    }
    return prisma.survey.update({
      where: { id: surveyId },
      data: { active: !existing.active },
    });
  }

  static async delete(id, permanent = false) {
    const surveyId = parseInt(id, 10);
    if (isNaN(surveyId)) {
      const error = new Error('Invalid survey ID provided');
      error.statusCode = 400;
      throw error;
    }

    const existing = await prisma.survey.findUnique({ where: { id: surveyId } });
    if (!existing) {
      const error = new Error('Survey not found or already deleted');
      error.statusCode = 404;
      throw error;
    }

    if (permanent) {
      return prisma.survey.delete({
        where: { id: surveyId },
      });
    }

    return prisma.survey.update({
      where: { id: surveyId },
      data: {
        deletedAt: new Date(),
        active: false,
      },
    });
  }
}
