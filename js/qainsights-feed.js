(function () {
    var feedUrl = 'https://qainsights.com/feed/';

    function firstParagraph(html) {
        var template = document.createElement('template');
        template.innerHTML = html || '';
        var paragraph = template.content.querySelector('p');
        return (paragraph ? paragraph.textContent : template.content.textContent).replace(/\s+/g, ' ').trim();
    }

    function formatDate(value) {
        var normalizedValue = /^\d{4}-\d{2}-\d{2} /.test(value) ? value.replace(' ', 'T') + 'Z' : value;
        var date = new Date(normalizedValue);
        if (isNaN(date.getTime())) {
            return '';
        }
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }

    function postLink(value) {
        try {
            var url = new URL(value, 'https://qainsights.com/');
            return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
        } catch (error) {
            return '';
        }
    }

    function renderPost(post) {
        var item = document.createElement('div');
        item.className = 'post';

        var date = document.createElement('div');
        date.className = 'date';
        date.textContent = formatDate(post.date || '');

        var heading = document.createElement('h1');
        var link = document.createElement('a');
        link.href = postLink(post.link);
        link.title = post.title || '';
        link.textContent = post.title || 'Untitled post';
        heading.appendChild(link);

        var summary = document.createElement('p');
        summary.textContent = firstParagraph(post.description);

        item.appendChild(date);
        item.appendChild(heading);
        if (summary.textContent) {
            item.appendChild(summary);
        }
        return item;
    }

    function readXmlFeed(xmlText) {
        var xml = new DOMParser().parseFromString(xmlText, 'text/xml');
        if (xml.querySelector('parsererror')) {
            throw new Error('Invalid feed XML');
        }
        return Array.prototype.slice.call(xml.querySelectorAll('item')).map(function (item) {
            function text(selector) {
                var node = item.querySelector(selector);
                return node ? node.textContent : '';
            }
            return {
                title: text('title'),
                link: text('link'),
                date: text('pubDate'),
                description: text('description')
            };
        });
    }

    function readJsonFeed(data) {
        if (!data || data.status !== 'ok' || !Array.isArray(data.items)) {
            throw new Error('Feed unavailable');
        }
        return data.items.map(function (item) {
            return {
                title: item.title,
                link: item.link,
                date: item.pubDate,
                description: item.description
            };
        });
    }

    function fetchFeed() {
        return fetch(feedUrl)
            .then(function (response) {
                if (!response.ok) {
                    throw new Error('Direct feed unavailable');
                }
                return response.text().then(readXmlFeed);
            })
            .catch(function () {
                var proxyUrl = 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(feedUrl);
                return fetch(proxyUrl).then(function (response) {
                    if (!response.ok) {
                        throw new Error('Feed proxy unavailable');
                    }
                    return response.json().then(readJsonFeed);
                });
            });
    }

    function initContainer(container) {
        if (!window.fetch) {
            return;
        }

        var initialCount = parseInt(container.getAttribute('data-initial-count'), 10) || 5;
        var batchSize = parseInt(container.getAttribute('data-batch-size'), 10) || 5;
        var posts = [];
        var renderedCount = 0;
        var observer = null;
        var sentinel = document.createElement('div');
        sentinel.className = 'feed-sentinel';
        sentinel.setAttribute('aria-hidden', 'true');
        container.insertAdjacentElement('afterend', sentinel);

        function allPostsRendered() {
            return posts.length > 0 && renderedCount >= posts.length;
        }

        function stopWatching() {
            if (observer) {
                observer.disconnect();
            }
            window.removeEventListener('scroll', loadMoreIfVisible);
            window.removeEventListener('resize', loadMoreIfVisible);
            sentinel.remove();
        }

        function appendBatch(count) {
            if (!posts.length || allPostsRendered()) {
                return;
            }
            var batch = posts.slice(renderedCount, renderedCount + count);
            batch.forEach(function (post) {
                container.appendChild(renderPost(post));
            });
            renderedCount += batch.length;
            if (allPostsRendered()) {
                stopWatching();
            }
        }

        function loadMoreIfVisible() {
            if (!posts.length || allPostsRendered()) {
                return;
            }
            var viewportHeight = window.innerHeight || document.documentElement.clientHeight;
            if (sentinel.getBoundingClientRect().top < viewportHeight + 100) {
                appendBatch(batchSize);
            }
        }

        fetchFeed()
            .then(function (fetchedPosts) {
                posts = fetchedPosts.filter(function (post) {
                    return post && postLink(post.link);
                });
                if (!posts.length) {
                    return;
                }
                container.textContent = '';
                appendBatch(initialCount);

                if (!allPostsRendered() && 'IntersectionObserver' in window) {
                    observer = new IntersectionObserver(function (entries) {
                        entries.forEach(function (entry) {
                            if (entry.isIntersecting) {
                                appendBatch(batchSize);
                            }
                        });
                    }, { rootMargin: '100px 0px' });
                    observer.observe(sentinel);
                } else if (!allPostsRendered()) {
                    window.addEventListener('scroll', loadMoreIfVisible, { passive: true });
                    window.addEventListener('resize', loadMoreIfVisible);
                    loadMoreIfVisible();
                }
            })
            .catch(function () {
                container.dataset.feedStatus = 'unavailable';
                sentinel.remove();
            });
    }

    function init() {
        Array.prototype.slice.call(document.querySelectorAll('[data-qainsights-feed]')).forEach(initContainer);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
}());
