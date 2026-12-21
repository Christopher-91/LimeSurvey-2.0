import { prisma } from '../../config/db.js';

export class StatsService {
  static async getSurveyStatistics(surveyId) {
    const sId = parseInt(surveyId, 10);

    const survey = await prisma.survey.findUnique({
      where: { id: sId },
      include: {
        questions: {
          where: { groupId: null, deletedAt: null },
          orderBy: { sortOrder: 'asc' },
          include: { options: { orderBy: { sortOrder: 'asc' } } },
        },
        groups: {
          orderBy: { sortOrder: 'asc' },
          include: {
            questions: {
              where: { deletedAt: null },
              orderBy: { sortOrder: 'asc' },
              include: { options: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
        _count: {
          select: { responses: true, voters: true },
        },
      },
    });

    if (!survey) {
      const error = new Error('Survey not found');
      error.statusCode = 404;
      throw error;
    }

    const responses = await prisma.response.findMany({
      where: { surveyId: sId },
      orderBy: { submitDate: 'desc' },
    });

    const allQuestions = [
      ...survey.questions,
      ...survey.groups.flatMap((g) => g.questions),
    ];

    const questionStats = allQuestions.map((q) => {
      const answersForQ = responses
        .map((r) => r.answers?.[q.code] ?? r.answers?.[q.id])
        .filter((val) => val !== undefined && val !== null && val !== '');

      const totalAnswered = answersForQ.length;

      // Stats for Choice Questions (Single, Multiple, Yes/No)
      if (['single_choice', 'multiple_choice', 'yes_no', 'rating'].includes(q.type)) {
        const optionCounts = {};

        // Initialize option counts
        if (q.options && q.options.length > 0) {
          q.options.forEach((opt) => {
            optionCounts[opt.code] = {
              code: opt.code,
              text: opt.text,
              count: 0,
              percentage: 0,
            };
          });
        } else if (q.type === 'yes_no') {
          optionCounts['Y'] = { code: 'Y', text: 'Yes', count: 0, percentage: 0 };
          optionCounts['N'] = { code: 'N', text: 'No', count: 0, percentage: 0 };
        } else if (q.type === 'rating') {
          for (let i = 1; i <= 5; i++) {
            optionCounts[String(i)] = { code: String(i), text: `${i} Stars`, count: 0, percentage: 0 };
          }
        }

        // Tally answers
        answersForQ.forEach((answer) => {
          if (Array.isArray(answer)) {
            answer.forEach((item) => {
              if (optionCounts[item]) {
                optionCounts[item].count += 1;
              } else {
                optionCounts[item] = { code: item, text: item, count: 1, percentage: 0 };
              }
            });
          } else {
            const key = String(answer);
            if (optionCounts[key]) {
              optionCounts[key].count += 1;
            } else {
              optionCounts[key] = { code: key, text: key, count: 1, percentage: 0 };
            }
          }
        });

        // Compute percentages
        Object.values(optionCounts).forEach((opt) => {
          opt.percentage = totalAnswered > 0 ? Math.round((opt.count / totalAnswered) * 100) : 0;
        });

        // Average for rating
        let averageRating = null;
        if (q.type === 'rating' && totalAnswered > 0) {
          const sum = answersForQ.reduce((acc, curr) => acc + (parseFloat(curr) || 0), 0);
          averageRating = (sum / totalAnswered).toFixed(1);
        }

        return {
          questionId: q.id,
          code: q.code,
          text: q.text,
          type: q.type,
          totalAnswered,
          options: Object.values(optionCounts),
          averageRating,
        };
      }

      // Stats for Ranking Choice Questions (1st to Nth Preference)
      if (q.type === 'ranking') {
        const optionStats = {};
        const nOptions = (q.options && q.options.length) || 0;

        if (q.options && q.options.length > 0) {
          q.options.forEach((opt) => {
            optionStats[opt.code] = {
              code: opt.code,
              text: opt.text,
              totalScore: 0,
              rankSum: 0,
              rankedCount: 0,
              firstChoiceCount: 0,
              rankDistribution: {},
            };
          });
        }

        answersForQ.forEach((answer) => {
          if (Array.isArray(answer)) {
            answer.forEach((item, rankIdx) => {
              const optCode = typeof item === 'object' && item !== null && item.code ? item.code : String(item);
              const rank = (typeof item === 'object' && item !== null && item.rank) ? parseInt(item.rank, 10) : (rankIdx + 1);
              let stat = optionStats[optCode];
              if (!stat) {
                stat = {
                  code: optCode,
                  text: optCode,
                  totalScore: 0,
                  rankSum: 0,
                  rankedCount: 0,
                  firstChoiceCount: 0,
                  rankDistribution: {},
                };
                optionStats[optCode] = stat;
              }
              stat.rankedCount += 1;
              stat.rankSum += rank;
              stat.totalScore += Math.max(1, nOptions - (rank - 1));
              if (rank === 1) stat.firstChoiceCount += 1;
              stat.rankDistribution[rank] = (stat.rankDistribution[rank] || 0) + 1;
            });
          }
        });

        const rankedOptions = Object.values(optionStats).map((stat) => {
          const avgRank = stat.rankedCount > 0 ? (stat.rankSum / stat.rankedCount).toFixed(2) : 'N/A';
          const firstChoicePct = totalAnswered > 0 ? Math.round((stat.firstChoiceCount / totalAnswered) * 100) : 0;
          return {
            ...stat,
            averageRank: avgRank,
            firstChoicePercentage: firstChoicePct,
            count: stat.firstChoiceCount,
            percentage: firstChoicePct,
          };
        });

        rankedOptions.sort((a, b) => {
          if (a.averageRank === 'N/A') return 1;
          if (b.averageRank === 'N/A') return -1;
          return parseFloat(a.averageRank) - parseFloat(b.averageRank);
        });

        return {
          questionId: q.id,
          code: q.code,
          text: q.text,
          type: q.type,
          totalAnswered,
          options: rankedOptions,
          rankingSummary: {
            winner: rankedOptions[0] ? rankedOptions[0].text : null,
          },
        };
      }

      // Stats for File Upload / Media Attachments Questions
      if (q.type === 'file_upload') {
        let totalFilesCount = 0;
        const allFiles = [];

        answersForQ.forEach((answer) => {
          if (Array.isArray(answer)) {
            answer.forEach((file) => {
              if (file && typeof file === 'object') {
                totalFilesCount++;
                allFiles.push(file);
              }
            });
          } else if (answer && typeof answer === 'object') {
            totalFilesCount++;
            allFiles.push(answer);
          }
        });

        let displayFiles = allFiles;
        if (survey.zeroKnowledgeEnabled) {
          displayFiles = [...allFiles];
          for (let i = displayFiles.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [displayFiles[i], displayFiles[j]] = [displayFiles[j], displayFiles[i]];
          }
        }

        return {
          questionId: q.id,
          code: q.code,
          text: q.text,
          type: q.type,
          totalAnswered,
          totalFiles: totalFilesCount,
          recentFiles: displayFiles.slice(0, 20),
          settings: q.settings,
        };
      }

      // For Text or Other questions
      // If Zero Knowledge Protocol is active, shuffle answers to prevent correlation with timestamps
      let textAnswers = answersForQ;
      if (survey.zeroKnowledgeEnabled) {
        textAnswers = [...answersForQ];
        for (let i = textAnswers.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [textAnswers[i], textAnswers[j]] = [textAnswers[j], textAnswers[i]];
        }
      }

      return {
        questionId: q.id,
        code: q.code,
        text: q.text,
        type: q.type,
        totalAnswered,
        recentResponses: textAnswers.slice(0, 10),
      };
    });

    // =========================================================================
    // Question Drop-Off / Funnel Analytics (Anonymous & ZK-safe)
    // =========================================================================
    const funnelQuestions = allQuestions.filter((q) => !q.settings?.isGroupHeader);
    const sessions = await prisma.surveySession.findMany({
      where: { surveyId: sId },
      select: {
        reachedQuestionIdx: true,
        answeredCodes: true,
        completed: true,
      },
    });

    const abandonedSessions = sessions.filter((s) => !s.completed);
    const completedSubmissions = responses.length;
    const totalStarts = abandonedSessions.length + completedSubmissions;

    const normalizedAbandoned = abandonedSessions.map((s) => {
      const codesSet = new Set(Array.isArray(s.answeredCodes) ? s.answeredCodes.map(String) : []);
      let maxAnsweredIdx = -1;
      funnelQuestions.forEach((fq, fIdx) => {
        if (codesSet.has(fq.code) || codesSet.has(String(fq.id))) {
          maxAnsweredIdx = fIdx;
        }
      });
      const maxIdx = Math.max(0, funnelQuestions.length - 1);
      const furthestIdx = Math.min(maxIdx, Math.max(s.reachedQuestionIdx || 0, maxAnsweredIdx));
      return {
        codesSet,
        furthestIdx,
      };
    });

    const funnelSteps = funnelQuestions.map((q, idx) => {
      const abandonedReached = normalizedAbandoned.filter((s) => s.furthestIdx >= idx).length;
      const reachedCount = completedSubmissions + abandonedReached;

      const completedAnswered = responses.filter((r) => {
        const val = r.answers?.[q.code] ?? r.answers?.[q.id];
        return val !== undefined && val !== null && val !== '' && !(Array.isArray(val) && val.length === 0);
      }).length;
      const abandonedAnswered = normalizedAbandoned.filter(
        (s) => s.codesSet.has(q.code) || s.codesSet.has(String(q.id))
      ).length;
      const answeredCount = completedAnswered + abandonedAnswered;

      const droppedCount = normalizedAbandoned.filter((s) => s.furthestIdx === idx).length;
      const dropOffRate = reachedCount > 0 ? Math.round((droppedCount / reachedCount) * 100) : 0;
      const completionRate = reachedCount > 0 ? Math.round((answeredCount / reachedCount) * 100) : 0;
      const reachRate = totalStarts > 0 ? Math.round((reachedCount / totalStarts) * 100) : 0;

      return {
        questionId: q.id,
        questionNumber: idx + 1,
        code: q.code,
        text: q.text,
        type: q.type,
        mandatory: Boolean(q.mandatory),
        reachedCount,
        answeredCount,
        droppedCount,
        dropOffRate,
        completionRate,
        reachRate,
      };
    });

    let bottleneckQuestion = null;
    for (const stepItem of funnelSteps) {
      if (
        stepItem.droppedCount > 0 &&
        (!bottleneckQuestion ||
          stepItem.droppedCount > bottleneckQuestion.droppedCount ||
          (stepItem.droppedCount === bottleneckQuestion.droppedCount &&
            stepItem.dropOffRate > bottleneckQuestion.dropOffRate))
      ) {
        bottleneckQuestion = {
          questionNumber: stepItem.questionNumber,
          code: stepItem.code,
          text: stepItem.text,
          droppedCount: stepItem.droppedCount,
          dropOffRate: stepItem.dropOffRate,
        };
      }
    }

    const overallFunnelCompletionRate =
      totalStarts > 0
        ? Math.round((completedSubmissions / totalStarts) * 100)
        : completedSubmissions > 0
        ? 100
        : 0;

    return {
      surveyId: survey.id,
      title: survey.title,
      active: Boolean(survey.active),
      startDate: survey.startDate,
      expires: survey.expires,
      maxResponses: survey.maxResponses ?? null,
      zeroKnowledgeEnabled: Boolean(survey.zeroKnowledgeEnabled),
      totalResponses: responses.length,
      totalVoters: survey._count.voters,
      completionRate:
        survey._count.voters > 0
          ? Math.round((responses.length / survey._count.voters) * 100)
          : 100,
      latestSubmissionAt:
        !survey.zeroKnowledgeEnabled && responses[0]?.submitDate
          ? responses[0].submitDate
          : null,
      questions: questionStats,
      funnelAnalytics: {
        totalStarts,
        completedSubmissions,
        abandonedSessions: abandonedSessions.length,
        overallFunnelCompletionRate,
        bottleneckQuestion,
        steps: funnelSteps,
      },
    };
  }
}
