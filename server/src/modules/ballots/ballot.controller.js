import { BallotService } from './ballot.service.js';

export class BallotController {
  static async getJurisdictions(req, res, next) {
    try {
      const regions = BallotService.getJurisdictions();
      res.status(200).json({
        success: true,
        data: { regions },
      });
    } catch (error) {
      next(error);
    }
  }

  static async create(req, res, next) {
    try {
      const election = await BallotService.createElection(req.body, req.user);
      res.status(201).json({
        success: true,
        data: { election },
      });
    } catch (error) {
      next(error);
    }
  }

  static async list(req, res, next) {
    try {
      const elections = await BallotService.listElections();
      res.status(200).json({
        success: true,
        data: { elections },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getDetails(req, res, next) {
    try {
      const data = await BallotService.getElectionDetails(req.params.id);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async deleteElection(req, res, next) {
    try {
      const data = await BallotService.deleteElection(req.params.id, req.user);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async downloadTemplate(req, res, next) {
    try {
      const format = req.query.format || 'csv';
      const result = await BallotService.generateTemplate(req.params.id, format);
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      return res.send(result.buffer);
    } catch (error) {
      next(error);
    }
  }

  static async uploadBallots(req, res, next) {
    try {
      const files = req.files && req.files.length > 0 ? req.files : req.file ? [req.file] : [];
      const data = await BallotService.processUploads(req.params.id, files, req.user);
      res.status(201).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async adjudicateVote(req, res, next) {
    try {
      const data = await BallotService.adjudicateVote(
        req.params.id,
        req.params.voteId,
        req.body,
        req.user
      );
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async deleteUpload(req, res, next) {
    try {
      const data = await BallotService.deleteUpload(req.params.id, req.params.uploadId);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async streamUploadFile(req, res, next) {
    try {
      const fileInfo = await BallotService.getUploadFile(req.params.id, req.params.uploadId);
      res.setHeader('Content-Type', fileInfo.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${encodeURIComponent(fileInfo.originalFilename)}"`
      );
      return res.sendFile(fileInfo.filePath);
    } catch (error) {
      next(error);
    }
  }

  static async exportTally(req, res, next) {
    try {
      const format = req.query.format || 'csv';
      const result = await BallotService.exportTallyReport(req.params.id, format);
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      return res.send(result.buffer);
    } catch (error) {
      next(error);
    }
  }

  static async certify(req, res, next) {
    try {
      const data = await BallotService.certifyElection(req.params.id, req.user);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async publishResults(req, res, next) {
    try {
      const publish = req.body?.publish !== false;
      const data = await BallotService.publishResults(req.params.id, publish, req.user);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async listPublicPublished(req, res, next) {
    try {
      const elections = await BallotService.listPublicPublished();
      res.status(200).json({
        success: true,
        data: { elections },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getPublicResults(req, res, next) {
    try {
      const data = await BallotService.getPublicResults(req.params.code);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async exportPublicTally(req, res, next) {
    try {
      const format = req.query.format || 'csv';
      const result = await BallotService.exportPublicTallyReport(req.params.code, format);
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      return res.send(result.buffer);
    } catch (error) {
      next(error);
    }
  }
}
