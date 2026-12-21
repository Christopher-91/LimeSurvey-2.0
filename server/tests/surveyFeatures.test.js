import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { ResponseService } from '../src/modules/responses/response.service.js';
import { StatsService } from '../src/modules/stats/stats.service.js';
import { SurveyService } from '../src/modules/surveys/survey.service.js';

describe('Survey Schedule, Response Quotas & Drop-Off Funnel Analytics', () => {
  const createdSurveyIds = [];
  let adminUser = null;
  let adminAuthHeader = '';

  beforeAll(async () => {
    await prisma.$connect();

    const uniq = Date.now();
    const hashedPassword = await bcrypt.hash('QuotaTest123!', 10);
    adminUser = await prisma.user.create({
      data: {
        username: `survey_feat_admin_${uniq}`,
        email: `survey_feat_admin_${uniq}@test.local`,
        password: hashedPassword,
        fullName: 'Survey Feature Tester',
        role: 'admin',
      },
    });
    const login = await AuthService.login({
      role: 'admin',
      identifier: adminUser.username,
      password: 'QuotaTest123!',
    });
    adminAuthHeader = `Bearer ${login.token}`;
  });

  afterAll(async () => {
    for (const sId of createdSurveyIds) {
      await prisma.survey.delete({ where: { id: sId } }).catch(() => {});
    }
    if (adminUser?.id) {
      await prisma.user.delete({ where: { id: adminUser.id } }).catch(() => {});
    }
  });

  it('rejects surveys where close timestamp is not after open timestamp', async () => {
    const now = Date.now();
    await expect(
      SurveyService.create(
        {
          title: 'Invalid Schedule Survey',
          startDate: new Date(now + 3600_000).toISOString(),
          expires: new Date(now + 1800_000).toISOString(),
          active: true,
        },
        adminUser.id
      )
    ).rejects.toThrow(/after the Open timestamp/i);
  });

  it('blocks submissions before startDate and auto-closes after expires timestamp', async () => {
    const futureStart = new Date(Date.now() + 3600_000).toISOString();
    const futureEnd = new Date(Date.now() + 7200_000).toISOString();

    const scheduledSurvey = await SurveyService.create(
      {
        title: 'Scheduled Future Survey',
        active: true,
        startDate: futureStart,
        expires: futureEnd,
        questions: [{ code: 'Q1', text: 'First question', type: 'short_text' }],
      },
      adminUser.id
    );
    createdSurveyIds.push(scheduledSurvey.id);

    // Take endpoint exposes scheduled surveySchedule
    const takeRes = await request(app).get(`/api/v1/surveys/${scheduledSurvey.id}/take`);
    expect(takeRes.status).toBe(200);
    expect(takeRes.body.data.surveySchedule.status).toBe('scheduled');
    expect(takeRes.body.data.surveySchedule.isOpen).toBe(false);

    // Submitting before open time must fail with 403
    await expect(
      ResponseService.submitResponse(scheduledSurvey.id, { Q1: 'Too early' }, null, '127.0.0.1')
    ).rejects.toThrow(/scheduled to open/i);

    // Move expires into the past and verify submission auto-closes survey
    await SurveyService.update(scheduledSurvey.id, {
      startDate: new Date(Date.now() - 7200_000).toISOString(),
      expires: new Date(Date.now() - 60_000).toISOString(),
    });

    await expect(
      ResponseService.submitResponse(scheduledSurvey.id, { Q1: 'Too late' }, null, '127.0.0.1')
    ).rejects.toThrow(/closed on/i);

    const dbSurveyAfterExpiry = await prisma.survey.findUnique({ where: { id: scheduledSurvey.id } });
    expect(dbSurveyAfterExpiry.active).toBe(false);
  });

  it('enforces maxResponses quota cap and automatically closes the survey once reached', async () => {
    const quotaSurvey = await SurveyService.create(
      {
        title: 'Max Quota Test Survey',
        active: true,
        maxResponses: 2,
        questions: [
          { code: 'Q1', text: 'Choice question', type: 'short_text', mandatory: true },
        ],
      },
      adminUser.id
    );
    createdSurveyIds.push(quotaSurvey.id);

    // Submission 1/2 succeeds; survey remains active
    const sub1 = await ResponseService.submitResponse(quotaSurvey.id, { Q1: 'First' }, null, '127.0.0.1');
    expect(sub1.quotaReached).toBe(false);
    let refreshed = await prisma.survey.findUnique({ where: { id: quotaSurvey.id } });
    expect(refreshed.active).toBe(true);

    // Submission 2/2 succeeds and hits quota; survey auto-closes
    const sub2 = await ResponseService.submitResponse(quotaSurvey.id, { Q1: 'Second' }, null, '127.0.0.1');
    expect(sub2.quotaReached).toBe(true);
    refreshed = await prisma.survey.findUnique({ where: { id: quotaSurvey.id } });
    expect(refreshed.active).toBe(false);

    // Submission 3/2 is rejected cleanly with 403
    const sub3Res = await request(app)
      .post(`/api/v1/surveys/${quotaSurvey.id}/responses`)
      .send({ answers: { Q1: 'Third' } });
    expect(sub3Res.status).toBe(403);
    expect(sub3Res.body.error.message).toMatch(/quota/i);
  });

  it('tracks anonymous question progress and computes Question Drop-Off Funnel analytics', async () => {
    const funnelSurvey = await SurveyService.create(
      {
        title: 'Funnel Analytics Survey',
        active: true,
        zeroKnowledgeEnabled: true,
        questions: [
          { code: 'Q1', text: 'Role?', type: 'short_text', mandatory: true },
          { code: 'Q2', text: 'Department?', type: 'short_text', mandatory: false },
          { code: 'Q3', text: 'Final thoughts?', type: 'long_text', mandatory: false },
        ],
      },
      adminUser.id
    );
    createdSurveyIds.push(funnelSurvey.id);

    // Respondent A abandons after answering Q1 and reaching Q2
    const progRes = await request(app)
      .post(`/api/v1/surveys/${funnelSurvey.id}/progress`)
      .send({
        sessionKey: 'abandoned-session-alpha',
        reachedQuestionIdx: 1,
        answeredCodes: ['Q1'],
      });
    expect(progRes.status).toBe(200);
    expect(progRes.body.data.recorded).toBe(true);

    // Respondent B progresses and completes full submission
    await request(app)
      .post(`/api/v1/surveys/${funnelSurvey.id}/progress`)
      .send({
        sessionKey: 'completed-session-beta',
        reachedQuestionIdx: 1,
        answeredCodes: ['Q1', 'Q2'],
      });

    const submitRes = await request(app)
      .post(`/api/v1/surveys/${funnelSurvey.id}/responses`)
      .send({
        sessionKey: 'completed-session-beta',
        answers: { Q1: 'Engineer', Q2: 'Platform', Q3: 'Looks great' },
      });
    expect(submitRes.status).toBe(201);

    // Check Stats API funnelAnalytics breakdown
    const statsRes = await request(app)
      .get(`/api/v1/surveys/${funnelSurvey.id}/statistics`)
      .set('Authorization', adminAuthHeader);
    expect(statsRes.status).toBe(200);

    const { funnelAnalytics } = statsRes.body.data.stats;
    expect(funnelAnalytics.totalStarts).toBe(2);
    expect(funnelAnalytics.completedSubmissions).toBe(1);
    expect(funnelAnalytics.abandonedSessions).toBe(1);
    expect(funnelAnalytics.overallFunnelCompletionRate).toBe(50);
    expect(funnelAnalytics.steps).toHaveLength(3);

    const [step1, step2, step3] = funnelAnalytics.steps;
    expect(step1.reachedCount).toBe(2);
    expect(step1.answeredCount).toBe(2);
    expect(step1.droppedCount).toBe(0);

    expect(step2.reachedCount).toBe(2);
    expect(step2.answeredCount).toBe(1);
    expect(step2.droppedCount).toBe(1);
    expect(step2.dropOffRate).toBe(50);

    expect(step3.reachedCount).toBe(1);
    expect(step3.answeredCount).toBe(1);
    expect(step3.droppedCount).toBe(0);

    expect(funnelAnalytics.bottleneckQuestion).toBeTruthy();
    expect(funnelAnalytics.bottleneckQuestion.code).toBe('Q2');
    expect(funnelAnalytics.bottleneckQuestion.dropOffRate).toBe(50);
  });
});
