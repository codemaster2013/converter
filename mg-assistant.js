(function () {
  'use strict';

  var scriptUrl = document.currentScript && document.currentScript.src;
  if (!scriptUrl) return;
  var siteBase = new URL('.', scriptUrl);
  var indexPromise;
  var stopWords = new Set(('a an and are as at be can could did do does for from get give how i in is it me my of on or our please the this to we what when where which who why with you your').split(' '));
  var aliases = {
    combine: ['merge'], compress: ['shrink'], convert: ['converter', 'conversion'],
    converter: ['convert', 'conversion'], heic: ['iphone'], image: ['photo', 'picture'],
    merge: ['combine'], offline: ['internet'], photo: ['image', 'picture'],
    picture: ['image', 'photo'], private: ['privacy'], privacy: ['private'],
    remove: ['strip'], shrink: ['compress'], sign: ['signature'], size: ['kb', 'pixels'],
    upload: ['uploaded'], uploaded: ['upload'], unlock: ['password']
  };

  function tokens(text) {
    return String(text).toLowerCase().match(/[a-z0-9]+/g) || [];
  }

  function expand(text) {
    var result = new Set();
    tokens(text).forEach(function (word) {
      if (word.length < 2 || stopWords.has(word)) return;
      result.add(word);
      (aliases[word] || []).forEach(function (alias) { result.add(alias); });
    });
    return result;
  }

  function visibleText(doc) {
    Array.prototype.forEach.call(doc.querySelectorAll('script,style,nav,header,footer,form,button,svg,noscript'), function (node) {
      node.remove();
    });
    return Array.prototype.map.call(doc.querySelectorAll('h2,h3,p,li,.faq'), function (node) {
      return (node.textContent || '').replace(/\s+/g, ' ').trim();
    }).filter(function (text, index, all) {
      return text.length > 24 && all.indexOf(text) === index;
    });
  }

  function loadIndex() {
    if (indexPromise) return indexPromise;
    indexPromise = fetch(new URL('sitemap.xml', siteBase).href).then(function (response) {
      if (!response.ok) throw new Error('Could not load the site map.');
      return response.text();
    }).then(function (xml) {
      var sitemap = new DOMParser().parseFromString(xml, 'application/xml');
      var paths = Array.prototype.map.call(sitemap.getElementsByTagName('loc'), function (loc) {
        var parsed = new URL(loc.textContent);
        var name = parsed.pathname.split('/').pop();
        var sameSite = parsed.origin === siteBase.origin;
        var canonicalSite = parsed.origin === 'https://codemaster2013.github.io' &&
          parsed.pathname.indexOf('/converter/') === 0;
        if ((!sameSite && !canonicalSite) || !/^[a-z0-9 _()-]+\.html$/i.test(name) ||
            /^index \([2-5]\)\.html$/i.test(name)) return null;
        return new URL(name || 'index.html', siteBase).href;
      }).filter(function (url, index, all) { return url && all.indexOf(url) === index; });
      return Promise.all(paths.map(function (url) {
        return fetch(url).then(function (response) {
          if (!response.ok) return null;
          return response.text().then(function (html) {
            var doc = new DOMParser().parseFromString(html, 'text/html');
            var title = (doc.querySelector('h1') || doc.querySelector('title'));
            return {
              url: url,
              title: title ? title.textContent.replace(/\s+/g, ' ').trim() : 'MediaGrabber Pro',
              passages: visibleText(doc)
            };
          });
        }).catch(function () { return null; });
      }));
    }).then(function (pages) {
      var usable = pages.filter(function (page) { return page && page.passages.length; });
      if (!usable.length) throw new Error('No website pages could be loaded.');
      return usable;
    }).catch(function (error) {
      indexPromise = null;
      throw error;
    });
    return indexPromise;
  }

  function findAnswers(query, pages) {
    var wanted = expand(query);
    if (!wanted.size) return [];
    var minimumMatches = wanted.size <= 2 ? wanted.size : Math.max(2, Math.ceil(wanted.size * 0.45));
    var hits = [];
    pages.forEach(function (page) {
      page.passages.forEach(function (passage) {
        var passageTerms = expand(passage);
        var matches = 0;
        wanted.forEach(function (word) { if (passageTerms.has(word)) matches++; });
        var relevance = matches / wanted.size;
        if (matches >= minimumMatches && relevance >= 0.25) {
          hits.push({ page: page, text: passage, matches: matches, relevance: relevance });
        }
      });
    });
    hits.sort(function (a, b) {
      return b.matches - a.matches || b.relevance - a.relevance || a.text.length - b.text.length;
    });
    var selected = [], usedPassages = new Set();
    hits.forEach(function (hit) {
      var key = hit.text.toLowerCase();
      if (selected.length < 3 && !usedPassages.has(key)) {
        selected.push(hit);
        usedPassages.add(key);
      }
    });
    return selected;
  }

  var style = document.createElement('style');
  style.textContent = [
    '.mg-assistant-launch{position:fixed;z-index:9998;right:22px;bottom:22px;border:0;border-radius:999px;padding:13px 18px;background:#7c3aed;color:#fff;font:600 14px system-ui,sans-serif;box-shadow:0 8px 28px #0005;cursor:pointer}',
    '.mg-assistant-panel[hidden]{display:none}',
    '.mg-assistant-panel{position:fixed;z-index:9999;right:22px;bottom:82px;width:min(390px,calc(100vw - 28px));max-height:min(620px,calc(100vh - 110px));display:flex;flex-direction:column;overflow:hidden;border:1px solid #8b5cf666;border-radius:18px;background:#111827;color:#f9fafb;box-shadow:0 16px 50px #0009;font:14px/1.5 system-ui,sans-serif}',
    '.mg-assistant-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:#1f2937}',
    '.mg-assistant-head strong{font-size:15px}.mg-assistant-close{border:0;background:none;color:inherit;font-size:24px;cursor:pointer}',
    '.mg-assistant-intro{padding:12px 16px 4px;color:#cbd5e1;font-size:12px}',
    '.mg-assistant-messages{overflow:auto;min-height:100px;padding:8px 14px;display:flex;flex-direction:column;gap:10px}',
    '.mg-assistant-message{padding:10px 12px;border-radius:12px;background:#1f2937;overflow-wrap:anywhere}',
    '.mg-assistant-message[data-role="user"]{align-self:flex-end;background:#4c1d95;max-width:90%}',
    '.mg-assistant-result{margin:8px 0}.mg-assistant-result p{margin:4px 0;color:inherit;font-size:13px}',
    '.mg-assistant-result a{color:#c4b5fd}.mg-assistant-status{color:#cbd5e1;font-size:12px}',
    '.mg-assistant-form{display:flex;gap:8px;padding:12px;border-top:1px solid #374151}',
    '.mg-assistant-input{min-width:0;flex:1;border:1px solid #4b5563;border-radius:10px;padding:10px;background:#030712;color:#fff;font:inherit}',
    '.mg-assistant-send{border:0;border-radius:10px;padding:0 14px;background:#7c3aed;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer}',
    '.mg-assistant-send:disabled{opacity:.6;cursor:wait}',
    '@media(max-width:480px){.mg-assistant-launch{right:14px;bottom:14px}.mg-assistant-panel{right:14px;bottom:72px}}'
  ].join('');
  document.head.appendChild(style);

  var launch = document.createElement('button');
  launch.type = 'button';
  launch.className = 'mg-assistant-launch';
  launch.textContent = 'Ask the site assistant';
  launch.setAttribute('aria-expanded', 'false');
  launch.setAttribute('aria-controls', 'mg-assistant-panel');

  var panel = document.createElement('section');
  panel.id = 'mg-assistant-panel';
  panel.className = 'mg-assistant-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'MediaGrabber Pro website assistant');
  panel.hidden = true;

  var head = document.createElement('div');
  head.className = 'mg-assistant-head';
  var heading = document.createElement('strong');
  heading.textContent = 'MediaGrabber Pro Assistant';
  var close = document.createElement('button');
  close.type = 'button';
  close.className = 'mg-assistant-close';
  close.setAttribute('aria-label', 'Close assistant');
  close.textContent = '×';
  head.appendChild(heading);
  head.appendChild(close);

  var intro = document.createElement('div');
  intro.className = 'mg-assistant-intro';
  intro.textContent = 'Ask about this website’s tools, features, or instructions. Replies quote this site only; your question stays in this browser.';
  var messages = document.createElement('div');
  messages.className = 'mg-assistant-messages';
  messages.setAttribute('aria-live', 'polite');
  var form = document.createElement('form');
  form.className = 'mg-assistant-form';
  var input = document.createElement('input');
  input.className = 'mg-assistant-input';
  input.type = 'text';
  input.maxLength = 300;
  input.required = true;
  input.placeholder = 'Ask about a converter tool…';
  input.setAttribute('aria-label', 'Ask a question about MediaGrabber Pro');
  var send = document.createElement('button');
  send.className = 'mg-assistant-send';
  send.type = 'submit';
  send.textContent = 'Ask';
  form.appendChild(input);
  form.appendChild(send);
  panel.appendChild(head);
  panel.appendChild(intro);
  panel.appendChild(messages);
  panel.appendChild(form);
  document.body.appendChild(launch);
  document.body.appendChild(panel);

  function addMessage(role, text) {
    var message = document.createElement('div');
    message.className = 'mg-assistant-message';
    message.dataset.role = role;
    message.textContent = text;
    messages.appendChild(message);
    messages.scrollTop = messages.scrollHeight;
    return message;
  }

  function setOpen(open) {
    panel.hidden = !open;
    launch.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
    else launch.focus();
  }

  launch.addEventListener('click', function () { setOpen(panel.hidden); });
  close.addEventListener('click', function () { setOpen(false); });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var question = input.value.trim();
    if (!question) return;
    addMessage('user', question);
    input.value = '';
    send.disabled = true;
    var status = addMessage('assistant', 'Searching this website…');
    loadIndex().then(function (pages) {
      var answers = findAnswers(question, pages);
      status.textContent = '';
      if (!answers.length) {
        status.textContent = 'I can only help with MediaGrabber Pro tools and website documentation. I couldn’t find a relevant answer in this site’s pages.';
        return;
      }
      status.textContent = 'From this website:';
      answers.forEach(function (answer) {
        var result = document.createElement('div');
        result.className = 'mg-assistant-result';
        var link = document.createElement('a');
        link.href = answer.page.url;
        link.textContent = answer.page.title;
        var excerpt = document.createElement('p');
        excerpt.textContent = answer.text;
        result.appendChild(link);
        result.appendChild(excerpt);
        status.appendChild(result);
      });
      messages.scrollTop = messages.scrollHeight;
    }).catch(function () {
      status.textContent = 'I couldn’t load this website’s documentation. Please try again when the site is available.';
    }).then(function () {
      send.disabled = false;
      input.focus();
    });
  });
})();
