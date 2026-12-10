import { Router } from 'express';
import {
  handleGetNews,
  handleGetNewsArticle,
  handleGetAPOD,
  handleGetLaunches,
  handleGetExoplanets,
  handleRefreshSource,
} from './newsController.js';

const router = Router();

router.get('/', handleGetNews);

router.get('/nasa', (req, res) => {
  req.query.category = 'NASA';
  return handleGetNews(req, res);
});

router.get('/spacex', (req, res) => {
  req.query.category = 'SpaceX';
  return handleGetNews(req, res);
});

router.get('/isro', (req, res) => {
  req.query.category = 'ISRO';
  return handleGetNews(req, res);
});

router.get('/esa', (req, res) => {
  req.query.category = 'ESA';
  return handleGetNews(req, res);
});

router.get('/astronomy', (req, res) => {
  req.query.category = 'Astronomy';
  return handleGetNews(req, res);
});

router.get('/exoplanets', (req, res) => {
  req.query.category = 'Exoplanets';
  return handleGetNews(req, res);
});

router.get('/apod', handleGetAPOD);
router.get('/launches', handleGetLaunches);
router.get('/exoplanets-data', handleGetExoplanets);

router.get('/:id', handleGetNewsArticle);

router.post('/refresh/:source', handleRefreshSource);

export default router;
