import { CONFIG, getCategoryColor, getLanguageColor } from '../config.js';
import GitHubAPI from './github-api.js';

const DAY_MS = 86_400_000;
const DATE_RANGE_DAYS = { week: 7, month: 30, year: 365 };
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

class GitHubDashboard {
    constructor() {
        this.api = new GitHubAPI();
        this.currentCategory = 'AI';
        this.currentSort = 'stars';
        this.currentPage = 0;
        this.isLoading = false;
        this.hasMoreLive = false;
        this.visibleLimit = CONFIG.PER_PAGE;
        this.currentRepos = [];
        this.source = null;
        this.requestId = 0;
        
        this.initialize();
    }

    initialize() {
        this.setupEventListeners();
        this.renderCategoryFilters();
        this.setupResponsiveFilters();
        this.setupViralFeatures();
        this.setupShareButtons();
        this.loadRepositories();
        this.setupTheme();
    }

    setupEventListeners() {
        // Category filter buttons
        document.getElementById('category-filters').addEventListener('click', (e) => {
            const button = e.target.closest('.category-btn');
            if (button) this.handleCategoryChange(button.dataset.category);
        });

        document.getElementById('category-select').addEventListener('change', (e) => {
            this.handleCategoryChange(e.target.value);
        });

        document.getElementById('sort-select').addEventListener('change', (e) => {
            this.currentSort = e.target.value;
            this.applyFilters();
        });

        document.getElementById('date-range').addEventListener('change', () => this.applyFilters());
        document.getElementById('language-filter').addEventListener('change', () => this.applyFilters());

        // Reset filters
        document.getElementById('reset-filters').addEventListener('click', () => {
            this.resetFilters();
        });

        document.getElementById('show-results').addEventListener('click', () => {
            document.getElementById('filter-details').open = false;
            document.getElementById('results-heading').focus();
        });

        // Load more
        document.getElementById('load-more').addEventListener('click', () => {
            this.loadMore();
        });

        // Theme toggle
        document.querySelector('.theme-toggle').addEventListener('click', () => {
            this.toggleTheme();
        });

        // Refresh button
        document.querySelector('.refresh-btn').addEventListener('click', () => {
            this.refreshData();
        });

        // Retry button
        document.querySelector('.retry-btn')?.addEventListener('click', () => {
            this.loadRepositories(this.source === 'live' && this.currentPage > 0);
        });
    }

    renderCategoryFilters() {
        const container = document.getElementById('category-filters');
        const select = document.getElementById('category-select');
        container.innerHTML = '';
        
        Object.keys(CONFIG.CATEGORIES).forEach(category => {
            const button = document.createElement('button');
            button.className = `category-btn ${category === this.currentCategory ? 'active' : ''}`;
            button.type = 'button';
            button.dataset.category = category;
            button.setAttribute('aria-pressed', String(category === this.currentCategory));
            button.innerHTML = `
                <i class="fas fa-${this.getCategoryIcon(category)}" aria-hidden="true"></i>
                ${category}
            `;
            button.style.setProperty('--category-color', getCategoryColor(category));
            container.appendChild(button);
            select.add(new Option(category, category));
        });
        select.value = this.currentCategory;
    }

    setupResponsiveFilters() {
        const desktop = window.matchMedia('(min-width: 1025px)');
        const details = document.getElementById('filter-details');
        const syncLayout = () => { details.open = desktop.matches; };
        syncLayout();
        desktop.addEventListener('change', syncLayout);
    }

    getCategoryIcon(category) {
        const icons = {
            'AI': 'brain',
            'Anime': 'play-circle',
            'FinTech': 'chart-line',
            'Web Dev': 'code',
            'Mobile': 'mobile-alt',
            'DevOps': 'server',
            'Gaming': 'gamepad',
            'Data Science': 'chart-bar',
            'Cybersecurity': 'shield-alt',
            'IoT': 'microchip',
            'Energy': 'bolt'
        };
        return icons[category] || 'folder';
    }

    // Add to your class methods
    setupViralFeatures() {
        // Show newsletter bar on 3rd visit
        const visitCount = parseInt(localStorage.getItem('visitCount') || '0');
        localStorage.setItem('visitCount', (visitCount + 1).toString());

        if (visitCount >= 2) {
            setTimeout(() => {
                const newsletterBar = document.getElementById('newsletter-bar');
                if (newsletterBar) newsletterBar.style.display = 'block';
            }, 3000);
        }

        // Newsletter form submission
        const newsletterForm = document.getElementById('newsletter-form');
        if (newsletterForm) {
            newsletterForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const email = newsletterForm.querySelector('input').value;
                // Simple mailto: for now - upgrade to Mailchimp later
                window.location.href = `mailto:trending@yourdomain.com?subject=Subscribe%20to%20GitHub%20Trends&body=Please%20subscribe%20me%20with%20email:%20${email}`;
                newsletterForm.innerHTML = '<p style="color:white;margin:0;">✅ Check your email to confirm!</p>';
            });
        }

        // Close newsletter button
        document.querySelector('.newsletter-close')?.addEventListener('click', () => {
            document.getElementById('newsletter-bar').style.display = 'none';
        });

        // Add share buttons to each repo card
        this.addShareButtonsToRepos();
    }

    addShareButtonsToRepos() {
        document.addEventListener('click', (e) => {
            const button = e.target.closest('.repo-share-btn');
            if (button) {
                this.shareTrigger = button;
                const repoCard = button.closest('.repo-card');
                const repoTitle = repoCard.querySelector('.repo-title a').textContent;
                const repoUrl = repoCard.querySelector('.repo-title a').href;
                const repoDescription = repoCard.querySelector('.repo-description').textContent;
                const repoCategory = repoCard.querySelector('.repo-category').textContent;

                this.showShareModal(repoTitle, repoUrl, repoDescription, repoCategory);
            }
        });
    }

    showShareModal(title, url, description = '', category = '') {
        // Store current repo data
        this.currentShareData = { title, url, description, category };

        // Get modal elements
        const modal = document.getElementById('share-modal');
        const textPreview = document.getElementById('share-text-preview');
        const urlPreview = document.getElementById('share-url-preview');
        const customText = document.getElementById('share-custom-text');

        // Update preview content
        const hashtags = category ? ` #${category.replace(/\s+/g, '')}` : '';
        const defaultText = `Check out "${title}"${hashtags} - trending on GitHub!`;

        textPreview.textContent = defaultText;
        urlPreview.textContent = url;
        customText.value = defaultText;

        // Show modal
        modal.style.display = 'flex';

        modal.querySelector('.share-modal-close').focus();
    }

    setupShareButtons() {
        const modal = document.getElementById('share-modal');
        const overlay = document.getElementById('share-modal-overlay');
        const closeBtn = document.querySelector('.share-modal-close');
        const customCopyBtn = document.getElementById('share-custom-copy');
        const customText = document.getElementById('share-custom-text');

        // Close modal functions
        const closeModal = () => {
            modal.style.display = 'none';
            this.currentShareData = null;
            this.shareTrigger?.focus();
        };

        // Close on overlay click
        overlay.addEventListener('click', closeModal);

        // Close on close button click
        closeBtn.addEventListener('click', closeModal);

        // Close on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modal.style.display === 'flex') {
                closeModal();
            }
        });

        // Share option buttons
        document.querySelectorAll('.share-option').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                this.handleShare(btn.dataset.platform);
            });
        });

        // Custom copy button
        customCopyBtn.addEventListener('click', () => {
            const text = customText.value.trim();
            const fullText = `${text}\n\n${this.currentShareData.url}`;
            this.copyShareText(fullText.trim(), customCopyBtn);
        });
    }

    handleShare(platform) {
        if (!this.currentShareData) return;

        const { title, url, category } = this.currentShareData;
        const hashtags = category ? ` #${category.replace(/\s+/g, '')} #GitHub` : ' #GitHub';

        let shareUrl = '';

        switch(platform) {
            case 'twitter':
                const twitterText = `Check out "${title}"${hashtags} - trending on GitHub!`;
                shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(twitterText)}&url=${encodeURIComponent(url)}`;
                break;

            case 'linkedin':
                // LinkedIn sharing URL
                const linkedinText = `I found this amazing GitHub repository trending in ${category}!`;
                const linkedinSummary = `Check out ${title} - it's currently trending on GitHub.`;
                shareUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}&summary=${encodeURIComponent(linkedinSummary)}`;
                break;

            case 'copy':
                this.copyShareText(url, document.querySelector('.share-option.copy'));
                return;

            default:
                return;
        }

        if (shareUrl) {
            window.open(shareUrl, '_blank', 'width=600,height=500');
        }
    }

    async copyShareText(text, button) {
        button.disabled = true;
        try {
            await navigator.clipboard.writeText(text);
            this.showToast('Copied to clipboard.', 'success');
        } catch {
            this.showToast('Could not access the clipboard.', 'error');
        } finally {
            button.disabled = false;
        }
    }

    async loadRepositories(append = false) {
        if (append && (this.isLoading || !this.hasMoreLive)) return;

        const requestId = ++this.requestId;
        const category = this.currentCategory;
        const api = this.api;
        const page = append ? this.currentPage + 1 : 1;
        if (!append) {
            this.currentRepos = [];
            this.currentPage = 0;
            this.source = null;
            this.hasMoreLive = false;
        }

        this.showLoading(append);
        this.hideError();
        this.renderResults();

        try {
            const snapshot = append ? null : await api.getCategorySnapshot(category);
            if (requestId !== this.requestId) return;

            if (snapshot) {
                this.source = 'snapshot';
                this.currentRepos = snapshot;
            } else {
                const { repos, hasMore } = await api.fetchFromGitHubAPI(category, page);
                if (requestId !== this.requestId) return;

                this.source = 'live';
                this.currentRepos = api.uniqueRepositories([...this.currentRepos, ...repos]);
                this.hasMoreLive = hasMore;
                this.currentPage = page;
            }

            this.updateLanguageOptions();
        } catch (error) {
            if (requestId !== this.requestId) return;
            this.showError(append ? 'Could not load more repositories. Please try again.' : error.message);
            console.error('Failed to load repositories:', error);
        } finally {
            if (requestId === this.requestId) {
                this.hideLoading();
                this.renderResults();
            }
        }
    }

    updateLanguageOptions() {
        const select = document.getElementById('language-filter');
        const selected = select.value;
        const languages = new Set(this.currentRepos.map(repo => repo.language).filter(Boolean));
        if (selected) languages.add(selected);
        select.replaceChildren(new Option('All Languages', ''));
        for (const language of [...languages].sort((a, b) => a.localeCompare(b))) {
            select.add(new Option(language, language));
        }
        select.value = selected;
    }

    renderResults() {
        const range = document.getElementById('date-range').value;
        const language = document.getElementById('language-filter').value;
        const cutoff = Date.now() - DATE_RANGE_DAYS[range] * DAY_MS;
        const matches = this.api.sortRepositories(this.currentRepos.filter(repo =>
            (!language || repo.language === language) &&
            (range === 'all' || Date.parse(repo.updated_at) >= cutoff)
        ), this.currentSort);
        const live = this.source === 'live';
        const visible = live ? matches : matches.slice(0, this.visibleLimit);

        document.getElementById('repos-container').innerHTML = visible.map(repo => this.createRepoCard(repo)).join('');
        document.getElementById('empty-state').hidden = !this.source || matches.length !== 0 || this.isLoading;
        document.getElementById('empty-text').textContent = live && this.hasMoreLive
            ? 'No matches in the results loaded so far.'
            : 'Try a different language or date range.';

        const more = document.getElementById('load-more');
        more.hidden = live ? !this.hasMoreLive : visible.length >= matches.length;
        more.disabled = this.isLoading;
        more.querySelector('span').textContent = this.isLoading ? 'Loading…' : 'Load More Repositories';

        const filterCount = Number(range !== 'all') + Number(Boolean(language));
        document.getElementById('active-filter-count').textContent = filterCount ? `(${filterCount})` : '';
        document.getElementById('results-title').textContent = this.currentCategory;
        const matchText = `${matches.length.toLocaleString()} ${matches.length === 1 ? 'match' : 'matches'}`;
        document.getElementById('result-summary').textContent = this.source
            ? live
                ? `${matchText} in ${this.currentRepos.length.toLocaleString()} loaded`
                : `Showing ${visible.length.toLocaleString()} of ${matchText}`
            : this.isLoading ? 'Loading repositories…' : 'Results unavailable';
        this.updateStats(this.source ? this.api.calculateStats(matches) : null);
    }

    createRepoCard(repo) {
        const categoryColor = getCategoryColor(repo.category);
        const languageColor = getLanguageColor(repo.language);
        const updatedAt = new Date(repo.updated_at).toLocaleDateString();
        const name = escapeHTML(repo.full_name);
        const repoUrl = `https://github.com/${repo.full_name.split('/').map(encodeURIComponent).join('/')}`;
        const starsPerDay = this.currentSort === 'stars-per-day' ? this.api.starsPerDay(repo) : 0;

        return `
            <article class="repo-card">
                <div class="repo-header">
                    <div>
                        <h3 class="repo-title">
                            <a href="${repoUrl}" target="_blank" rel="noopener noreferrer">
                                ${name}
                            </a>
                        </h3>
                        <span class="repo-category" style="border-color: ${categoryColor}; color: ${categoryColor}">
                            ${repo.category}
                        </span>
                    </div>
                    <div class="repo-actions">
                        <button class="repo-share-btn" type="button" aria-label="Share ${name}" title="Share repository">
                            <i class="fas fa-share-alt"></i>
                        </button>
                    </div>
                </div>
                
                <p class="repo-description">
                    ${escapeHTML(repo.description || 'No description provided.')}
                </p>
                
                <div class="repo-stats">
                    <div class="repo-stat" title="Stars">
                        <i class="fas fa-star"></i>
                        <span>${this.formatNumber(repo.stargazers_count)}</span>
                    </div>
                    <div class="repo-stat" title="Forks">
                        <i class="fas fa-code-branch"></i>
                        <span>${this.formatNumber(repo.forks_count)}</span>
                    </div>
                    <div class="repo-stat" title="Open Issues">
                        <i class="fas fa-exclamation-circle"></i>
                        <span>${this.formatNumber(repo.open_issues_count)}</span>
                    </div>
                    ${starsPerDay > 0 ? `
                        <div class="repo-stat" title="Lifetime average stars per day">
                            <i class="fas fa-fire"></i>
                            <span>${starsPerDay.toFixed(1)}/day</span>
                        </div>
                    ` : ''}
                </div>
                
                <div class="repo-footer">
                    <div class="repo-language">
                        ${repo.language ? `
                            <span class="language-color" style="background-color: ${languageColor}"></span>
                            <span>${escapeHTML(repo.language)}</span>
                        ` : ''}
                    </div>
                    <div class="repo-updated" title="Last updated">
                        Updated ${updatedAt}
                    </div>
                </div>
            </article>
        `;
    }

    formatNumber(num) {
        num = Number(num) || 0;
        if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
        if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
        return num || 0;
    }

    handleCategoryChange(category) {
        if (category === this.currentCategory) return;
        this.currentCategory = category;
        this.visibleLimit = CONFIG.PER_PAGE;
        this.updateActiveCategory();
        this.loadRepositories();
    }

    applyFilters() {
        this.visibleLimit = CONFIG.PER_PAGE;
        this.renderResults();
    }

    resetFilters() {
        document.getElementById('sort-select').value = this.currentSort = 'stars';
        document.getElementById('date-range').value = 'all';
        document.getElementById('language-filter').value = '';
        if (this.currentCategory === 'AI') {
            this.updateLanguageOptions();
            this.applyFilters();
        } else {
            this.handleCategoryChange('AI');
        }
    }

    loadMore() {
        if (this.isLoading) return;
        if (this.source === 'live') {
            this.loadRepositories(true);
        } else {
            this.visibleLimit += CONFIG.PER_PAGE;
            this.renderResults();
        }
    }

    updateActiveCategory() {
        document.getElementById('category-select').value = this.currentCategory;
        document.querySelectorAll('.category-btn').forEach(btn => {
            const active = btn.dataset.category === this.currentCategory;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
    }

    updateStats(stats) {
        for (const [id, value] of Object.entries({
            'total-repos': stats?.totalRepos,
            'total-stars': stats?.totalStars,
            'total-forks': stats?.totalForks,
            'total-languages': stats?.totalLanguages
        })) {
            document.getElementById(id).textContent = value?.toLocaleString() ?? '–';
        }
    }

    showLoading(append) {
        this.isLoading = true;
        document.getElementById('loading').hidden = append;
    }

    hideLoading() {
        this.isLoading = false;
        document.getElementById('loading').hidden = true;
    }

    showError(message) {
        const errorContainer = document.getElementById('error-message');
        errorContainer.querySelector('.error-text').textContent = message;
        errorContainer.style.display = 'block';
    }

    hideError() {
        document.getElementById('error-message').style.display = 'none';
    }

    setupTheme() {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const savedTheme = localStorage.getItem('theme');
        
        if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
            document.documentElement.setAttribute('data-theme', 'dark');
        }
    }

    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
    }

    refreshData() {
        this.api = new GitHubAPI();
        this.visibleLimit = CONFIG.PER_PAGE;
        this.loadRepositories();
    }

    showToast(message, type = 'success', duration = 3000) {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `
            <div class="toast-icon">
                ${type === 'success' ? '<i class="fas fa-check-circle"></i>' : 
                  type === 'error' ? '<i class="fas fa-exclamation-circle"></i>' :
                  '<i class="fas fa-info-circle"></i>'}
            </div>
            <div class="toast-content">
                <div class="toast-message">${message}</div>
            </div>
            <button class="toast-close" aria-label="Close notification">
                <i class="fas fa-times"></i>
            </button>
        `;

        container.appendChild(toast);

        // Auto-remove after duration
        const removeToast = () => {
            toast.style.animation = 'toastSlideIn 0.3s ease-out reverse';
            setTimeout(() => {
                if (toast.parentNode === container) {
                    container.removeChild(toast);
                }
            }, 300);
        };

        // Close button
        toast.querySelector('.toast-close').addEventListener('click', removeToast);

        // Auto-remove
        setTimeout(removeToast, duration);
    }
}

// Initialize dashboard when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    const dashboard = new GitHubDashboard();
    
    // Make dashboard available globally for debugging
    window.dashboard = dashboard;
});

// Share functions for LinkedIn
function shareToLinkedIn() {
    const url = encodeURIComponent(window.location.href);
    const title = encodeURIComponent('GitHub Repos Dashboard');
    const summary = encodeURIComponent('Check out this awesome GitHub repositories dashboard!');
    const linkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${url}`;
    window.open(linkedInUrl, '_blank', 'width=600,height=400');
}

function shareToTwitter() {
    const text = encodeURIComponent('Check out this GitHub Repos Dashboard!');
    const url = encodeURIComponent(window.location.href);
    const twitterUrl = `https://twitter.com/intent/tweet?text=${text}&url=${url}`;
    window.open(twitterUrl, '_blank', 'width=600,height=400');
}

function copyToClipboard() {
    navigator.clipboard.writeText(window.location.href).then(() => {
        alert('Link copied to clipboard!');
    });
}

// Make functions available globally
window.shareToLinkedIn = shareToLinkedIn;
window.shareToTwitter = shareToTwitter;
window.copyToClipboard = copyToClipboard;
