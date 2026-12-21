import { ResponseService } from './response.service.js';

export class ResponseController {
  static async recordProgress(req, res, next) {
    try {
      const { surveyId } = req.params;
      const result = await ResponseService.recordProgress(surveyId, req.body);
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async submitResponse(req, res, next) {
    try {
      const { surveyId } = req.params;
      const { answers, token, sessionKey } = req.body;
      const ipAddress = req.ip || req.headers['x-forwarded-for'];

      const response = await ResponseService.submitResponse(surveyId, answers, token, ipAddress, sessionKey);

      return res.status(201).json({
        success: true,
        data: {
          responseId: response.id,
          quotaReached: Boolean(response.quotaReached),
          message: 'Thank you! Your survey responses have been securely submitted.',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  static async listBySurvey(req, res, next) {
    try {
      const result = await ResponseService.listBySurvey(req.params.surveyId, req.query);
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getGhostComments(req, res, next) {
    try {
      const result = await ResponseService.listBySurvey(req.params.surveyId, { view: 'ghost_comments' });
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getAttendance(req, res, next) {
    try {
      const result = await ResponseService.listBySurvey(req.params.surveyId, { view: 'attendance' });
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
}
