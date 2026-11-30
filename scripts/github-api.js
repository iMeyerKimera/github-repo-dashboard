import { CONFIG } from '../config.js';

class GitHubAPI {
    constructor() {
        this.baseURL = CONFIG.GITHUB_API_BASE;
        this.headers = { 'Accept': 'application/vnd.github.v3+json' };

        if (CONFIG.TOKEN) {
            this.headers['Authorization'] = `token ${CONFIG.TOKEN}`;
        }

        this.cache = new Map();
        this.localData = null;
        this.localDataAge = null;
        this.localDataRequest = null;
    }

    async getCategorySnapshot(category) {
        if (!CONFIG.USE_LOCAL_DATA_FIRST) return null;

        const data = await this.getLocalData();
        if (!this.isLocalDataFresh() || !data[category]) return null;

        // Each bucket samples a different ranking. Sort their union, not the buckets.
        const buckets = Object.values(data[category]).filter(Array.isArray);
        return this.uniqueRepositories(buckets.flat()).map(repo => ({ ...repo, category }));
    }

    async getLocalData() {
        if (this.localData) return this.localData;

        this.localDataRequest ??= this.fetchLocalData().finally(() => {
            this.localDataRequest = null;
        });
        return this.localDataRequest;
    }

    async fetchLocalData() {
        try {
            const response = await fetch('data/data.json', { cache: 'no-cache' });
            if (!response.ok) return null;

            this.localData = await response.json();
            this.localDataAge = Date.now();
            return this.localData;
        } catch (error) {
            console.warn('Failed to load local data:', error.message);
            return null;
        }
    }

    isLocalDataFresh() {
        if (!this.localData || !this.localDataAge) return false;

        if (this.localData._last_updated) {
            const lastUpdated = Date.parse(this.localData._last_updated);
            const maxAge = CONFIG.LOCAL_DATA_MAX_AGE_DAYS * 86_400_000;
            return lastUpdated > Date.now() - maxAge;
        }

        return this.localDataAge > Date.now() - 3_600_000;
    }

    uniqueRepositories(repos) {
        return Array.from(new Map(repos.map(repo => [repo.id ?? repo.full_name, repo])).values());
    }

    calculateStats(repos) {
        return {
            totalRepos: repos.length,
            totalStars: repos.reduce((sum, repo) => sum + (repo.stargazers_count || 0), 0),
            totalForks: repos.reduce((sum, repo) => sum + (repo.forks_count || 0), 0),
            totalLanguages: new Set(repos.map(repo => repo.language).filter(Boolean)).size
        };
    }

    sortRepositories(repos, sort) {
        switch (sort) {
            case 'forks':
                return repos.sort((a, b) => b.forks_count - a.forks_count);
            case 'updated':
                return repos.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
            case 'newest':
                return repos.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
            case 'stars-per-day': {
                const now = Date.now();
                return repos.sort((a, b) => this.starsPerDay(b, now) - this.starsPerDay(a, now));
            }
            default:
                return repos.sort((a, b) => b.stargazers_count - a.stargazers_count);
        }
    }

    starsPerDay(repo, now = Date.now()) {
        const createdAt = Date.parse(repo.created_at);
        if (!Number.isFinite(createdAt)) return 0;
        return (repo.stargazers_count || 0) / Math.max(1, (now - createdAt) / 86_400_000);
    }

    async fetchFromGitHubAPI(category, page = 1) {
        const cacheKey = `${category}-${page}`;
        const cached = this.cache.get(cacheKey);
        if (CONFIG.USE_CACHE && cached && Date.now() - cached.timestamp < CONFIG.CACHE_DURATION) {
            return cached.data;
        }

        const topics = CONFIG.CATEGORIES[category] || [category.toLowerCase()];
        const query = `${topics.map(topic => `topic:${topic}`).join(' OR ')} stars:>10`;
        const url = new URL(`${this.baseURL}/search/repositories`);
        url.search = new URLSearchParams({
            q: query,
            sort: 'stars',
            order: 'desc',
            per_page: CONFIG.PER_PAGE,
            page
        });

        const response = await fetch(url, { headers: this.headers });
        if (response.status === 403 || response.status === 429) {
            throw new Error('GitHub search is temporarily unavailable. Please try again later.');
        }
        if (!response.ok) {
            throw new Error(`GitHub API error: ${response.status}`);
        }

        const data = await response.json();
        const repos = (data.items || []).map(repo => ({ ...repo, category }));
        const results = {
            repos,
            hasMore: repos.length === CONFIG.PER_PAGE &&
                page * CONFIG.PER_PAGE < Math.min(data.total_count ?? 1000, 1000)
        };

        if (CONFIG.USE_CACHE) {
            this.cache.set(cacheKey, { data: results, timestamp: Date.now() });
        }
        return results;
    }
}

export default GitHubAPI;
