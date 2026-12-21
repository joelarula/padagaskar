/**
 * Analytics and Analysis Archive Database for MCP Server
 * Stores analyzed articles, extracted fallacies, actors/speakers, keywords,
 * and computes statistics on fallacy usage patterns and actor profiles.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ANALYTICS_DB_PATH = path.join(__dirname, 'analytics.db');

export class AnalyticsDatabase {
  constructor() {
    this.db = new DatabaseSync(ANALYTICS_DB_PATH);
    this.initSchema();
  }

  initSchema() {
    this.db.exec('PRAGMA journal_mode = WAL;');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS articles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        publisher TEXT,
        author TEXT,
        published_date TEXT,
        lead TEXT,
        full_text TEXT,
        word_count INTEGER,
        analyzed_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS actors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        role_or_party TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS fallacies_ref (
        slug TEXT PRIMARY KEY,
        title_en TEXT NOT NULL,
        title_et TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fallacy_detections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        article_id INTEGER NOT NULL,
        actor_id INTEGER NOT NULL,
        target_actor_id INTEGER,
        fallacy_slug TEXT NOT NULL,
        quote TEXT NOT NULL,
        explanation TEXT NOT NULL,
        steelman TEXT,
        confidence INTEGER DEFAULT 90,
        detected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(article_id) REFERENCES articles(id) ON DELETE CASCADE,
        FOREIGN KEY(actor_id) REFERENCES actors(id) ON DELETE CASCADE,
        FOREIGN KEY(target_actor_id) REFERENCES actors(id) ON DELETE SET NULL,
        FOREIGN KEY(fallacy_slug) REFERENCES fallacies_ref(slug) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS keywords (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        keyword TEXT UNIQUE NOT NULL
      );

      CREATE TABLE IF NOT EXISTS article_keywords (
        article_id INTEGER NOT NULL,
        keyword_id INTEGER NOT NULL,
        PRIMARY KEY (article_id, keyword_id),
        FOREIGN KEY(article_id) REFERENCES articles(id) ON DELETE CASCADE,
        FOREIGN KEY(keyword_id) REFERENCES keywords(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_detections_actor ON fallacy_detections(actor_id);
      CREATE INDEX IF NOT EXISTS idx_detections_fallacy ON fallacy_detections(fallacy_slug);
      CREATE INDEX IF NOT EXISTS idx_articles_url ON articles(url);
    `);
  }

  // Populate lightweight fallacy reference table from main fallacies.db if empty
  syncFallaciesRef(fallaciesList = []) {
    const insertStmt = this.db.prepare(`
      INSERT OR IGNORE INTO fallacies_ref (slug, title_en, title_et) VALUES (?, ?, ?)
    `);

    for (const f of fallaciesList) {
      insertStmt.run(f.slug, f.title_en, f.title_et || f.title_en);
    }
  }

  getOrCreateActor(name, role_or_party = null) {
    if (!name) return null;
    const cleanName = name.trim();
    const existing = this.db.prepare('SELECT id FROM actors WHERE name = ? COLLATE NOCASE').get(cleanName);
    if (existing) return existing.id;

    const res = this.db.prepare('INSERT INTO actors (name, role_or_party) VALUES (?, ?)').run(cleanName, role_or_party);
    return Number(res.lastInsertRowid);
  }

  getOrCreateKeyword(keyword) {
    if (!keyword) return null;
    const clean = keyword.trim().toLowerCase();
    const existing = this.db.prepare('SELECT id FROM keywords WHERE keyword = ?').get(clean);
    if (existing) return existing.id;

    const res = this.db.prepare('INSERT INTO keywords (keyword) VALUES (?)').run(clean);
    return Number(res.lastInsertRowid);
  }

  /**
   * Records a full analysis of an article, its detections, actors, and keywords
   */
  recordAnalysis({
    url,
    title,
    publisher = null,
    author = null,
    published_date = null,
    lead = null,
    full_text = null,
    word_count = null,
    keywords = [],
    detections = []
  }) {
    if (!url || !title) {
      throw new Error('URL and title are required to record an analysis.');
    }

    // Insert or update article
    const articleRes = this.db.prepare(`
      INSERT INTO articles (
        url, title, publisher, author, published_date, lead, full_text, word_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(url) DO UPDATE SET
        title = excluded.title,
        publisher = excluded.publisher,
        author = excluded.author,
        published_date = excluded.published_date,
        lead = excluded.lead,
        full_text = excluded.full_text,
        word_count = excluded.word_count,
        analyzed_at = CURRENT_TIMESTAMP
    `).run(url, title, publisher, author, published_date, lead, full_text, word_count);

    const article = this.db.prepare('SELECT id FROM articles WHERE url = ?').get(url);
    const articleId = article.id;

    // Remove prior detections if re-analyzing this article
    this.db.prepare('DELETE FROM fallacy_detections WHERE article_id = ?').run(articleId);
    this.db.prepare('DELETE FROM article_keywords WHERE article_id = ?').run(articleId);

    // Save keywords
    if (Array.isArray(keywords)) {
      const linkKw = this.db.prepare('INSERT OR IGNORE INTO article_keywords (article_id, keyword_id) VALUES (?, ?)');
      for (const kw of keywords) {
        const kwId = this.getOrCreateKeyword(kw);
        if (kwId) linkKw.run(articleId, kwId);
      }
    }

    // Save detections
    const insertDet = this.db.prepare(`
      INSERT INTO fallacy_detections (
        article_id, actor_id, target_actor_id, fallacy_slug, quote, explanation, steelman, confidence
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const recordedDetections = [];
    for (const det of detections) {
      const actorId = this.getOrCreateActor(det.speaker || det.actor);
      const targetActorId = det.target ? this.getOrCreateActor(det.target) : null;

      // Ensure fallacy ref exists
      this.db.prepare('INSERT OR IGNORE INTO fallacies_ref (slug, title_en, title_et) VALUES (?, ?, ?)').run(
        det.fallacy_slug,
        det.fallacy_title_en || det.fallacy_slug,
        det.fallacy_title_et || det.fallacy_slug
      );

      const detRes = insertDet.run(
        articleId,
        actorId,
        targetActorId,
        det.fallacy_slug,
        det.quote || '',
        det.explanation || '',
        det.steelman || null,
        det.confidence || 90
      );

      recordedDetections.push({
        id: Number(detRes.lastInsertRowid),
        speaker: det.speaker || det.actor,
        target: det.target || null,
        fallacy_slug: det.fallacy_slug
      });
    }

    return {
      article_id: articleId,
      url,
      title,
      detections_count: recordedDetections.length,
      detections: recordedDetections
    };
  }

  /**
   * Computes aggregated fallacy frequency statistics across all analyzed articles
   */
  getFallacyStats() {
    const totalArticles = this.db.prepare('SELECT COUNT(*) as count FROM articles').get().count;
    const totalDetections = this.db.prepare('SELECT COUNT(*) as count FROM fallacy_detections').get().count;

    const ranking = this.db.prepare(`
      SELECT f.slug, f.title_en, f.title_et, 
             COUNT(d.id) AS detection_count,
             COUNT(DISTINCT d.article_id) AS distinct_articles,
             COUNT(DISTINCT d.actor_id) AS distinct_actors
      FROM fallacy_detections d
      JOIN fallacies_ref f ON f.slug = d.fallacy_slug
      GROUP BY f.slug
      ORDER BY detection_count DESC
    `).all();

    return {
      total_articles_analyzed: totalArticles,
      total_fallacies_detected: totalDetections,
      most_frequent_fallacies: ranking
    };
  }

  /**
   * Retrieves an actor profile: total detections, most frequent fallacies used, and quotes
   */
  getActorStats(actorName) {
    if (!actorName) return null;
    const actor = this.db.prepare('SELECT * FROM actors WHERE name = ? COLLATE NOCASE').get(actorName.trim());
    if (!actor) return null;

    const fallacyBreakdown = this.db.prepare(`
      SELECT f.slug, f.title_en, f.title_et, COUNT(d.id) AS count
      FROM fallacy_detections d
      JOIN fallacies_ref f ON f.slug = d.fallacy_slug
      WHERE d.actor_id = ?
      GROUP BY f.slug
      ORDER BY count DESC
    `).all(actor.id);

    const detections = this.db.prepare(`
      SELECT d.id, d.fallacy_slug, f.title_et, f.title_en, d.quote, d.explanation, d.steelman,
             a.title AS article_title, a.url AS article_url, a.published_date,
             t.name AS target_name
      FROM fallacy_detections d
      JOIN articles a ON a.id = d.article_id
      JOIN fallacies_ref f ON f.slug = d.fallacy_slug
      LEFT JOIN actors t ON t.id = d.target_actor_id
      WHERE d.actor_id = ?
      ORDER BY d.detected_at DESC
    `).all(actor.id);

    return {
      actor_name: actor.name,
      role_or_party: actor.role_or_party,
      total_fallacies_detected: detections.length,
      fallacy_breakdown: fallacyBreakdown,
      recent_detections: detections
    };
  }

  /**
   * Lists top actors by fallacy count
   */
  getTopActors(limit = 10) {
    return this.db.prepare(`
      SELECT act.name, act.role_or_party, COUNT(d.id) AS total_fallacies_detected,
             COUNT(DISTINCT d.article_id) AS distinct_articles_count
      FROM actors act
      JOIN fallacy_detections d ON d.actor_id = act.id
      GROUP BY act.id
      ORDER BY total_fallacies_detected DESC
      LIMIT ?
    `).all(limit);
  }

  /**
   * Lists analyzed articles
   */
  listAnalyzedArticles(limit = 20, offset = 0) {
    const articles = this.db.prepare(`
      SELECT a.id, a.url, a.title, a.publisher, a.author, a.published_date, a.analyzed_at,
             COUNT(d.id) AS total_fallacies_detected
      FROM articles a
      LEFT JOIN fallacy_detections d ON d.article_id = a.id
      GROUP BY a.id
      ORDER BY a.analyzed_at DESC
      LIMIT ? OFFSET ?
    `).all(limit, offset);

    return articles;
  }

  close() {
    this.db.close();
  }
}
