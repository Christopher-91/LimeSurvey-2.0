import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { BallotController } from './ballot.controller.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB per file
    files: 25,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (['.csv', '.png', '.pdf'].includes(ext)) {
      cb(null, true);
    } else {
      const err = new Error('Only .csv, .png, and .pdf ballot files are accepted.');
      err.statusCode = 400;
      cb(err, false);
    }
  },
});

const adminOnly = [authenticate, requireRole('admin', 'superadmin')];

// Public Read-Only Certified Election Results (must stay above /:id)
router.get('/public', BallotController.listPublicPublished);
router.get('/public/:code', BallotController.getPublicResults);
router.get('/public/:code/export', BallotController.exportPublicTally);

router.get('/jurisdictions', ...adminOnly, BallotController.getJurisdictions);
router.post('/', ...adminOnly, BallotController.create);
router.get('/', ...adminOnly, BallotController.list);
router.get('/:id', ...adminOnly, BallotController.getDetails);
router.post('/:id/certify', ...adminOnly, BallotController.certify);
router.patch('/:id/publish', ...adminOnly, BallotController.publishResults);
router.delete('/:id', ...adminOnly, BallotController.deleteElection);
router.get('/:id/template', ...adminOnly, BallotController.downloadTemplate);
router.post('/:id/upload', ...adminOnly, upload.array('ballots', 25), BallotController.uploadBallots);
router.patch('/:id/votes/:voteId/adjudicate', ...adminOnly, BallotController.adjudicateVote);
router.get('/:id/uploads/:uploadId/file', ...adminOnly, BallotController.streamUploadFile);
router.delete('/:id/uploads/:uploadId', ...adminOnly, BallotController.deleteUpload);
router.get('/:id/export', ...adminOnly, BallotController.exportTally);

export default router;
