// ===== CELEBRATORY PORTRAIT NPS DASHBOARD - JAVASCRIPT =====
// ===== FIXED IMAGE CAPTURE WITH NO TAINTED CANVAS ERROR =====

// Configuration
const CONFIG = {
    POWER_AUTOMATE_URL: 'https://default23f8ecfb6a9046c296ca4a362721b8.2c.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/ed1e99d7614649cab433e451b7a6737b/triggers/manual/paths/invoke?api-version=1&sp=%2Ftriggers%2Fmanual%2Frun&sv=1.0&sig=ocJdNvWXH6paiCY_k7zG6mpq2mOz_DTSrE8ShMX18OQ',
    CAROUSEL_INTERVAL: 25000, // 25 seconds
    MAX_RETRIES: 3,
    RETRY_DELAY: 1000,
    IMG_FOLDER: 'IMG/',
    IMG_EXTENSIONS: ['.jpg', '.jpeg', '.png', '.JPG', '.JPEG', '.PNG'],
    NEW_SURVEY_THRESHOLD_HOURS: 48,
    TIMEZONE: 'Asia/Manila',
    KIOSK_INACTIVITY_DELAY: 3000,
    KIOSK_AUTO_ENABLE: true,
    KIOSK_FULLSCREEN_ENABLED: true,
    CAPTURE_WIDTH: 500,
    CAPTURE_HEIGHT: 650
};

// State Management
const state = {
    surveys: [],
    currentIndex: 0,
    isPaused: false,
    intervalId: null,
    isFetching: false,
    imageCache: new Map(),
    isCapturing: false,
    currentCaptureData: null,
    failedImages: new Set()
};

// DOM Elements
const elements = {
    titleSection: document.getElementById('titleSection'),
    progressIndicator: document.getElementById('progressIndicator'),
    currentNum: document.getElementById('currentNum'),
    totalNum: document.getElementById('totalNum'),
    cardDisplay: document.getElementById('cardDisplay'),
    prevBtn: document.getElementById('prevBtn'),
    nextBtn: document.getElementById('nextBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    saveBtn: document.getElementById('saveBtn'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),
    refreshBtn: document.getElementById('refreshBtn'),
    lastUpdated: document.getElementById('lastUpdated'),
    surveyCount: document.getElementById('surveyCount'),
    
    // Capture overlay elements
    captureOverlay: document.getElementById('captureOverlay'),
    capturePreviewContainer: document.getElementById('capturePreviewContainer'),
    capturePreview: document.getElementById('capturePreview'),
    captureStatus: document.getElementById('captureStatus'),
    captureClose: document.getElementById('captureClose'),
    captureCancel: document.getElementById('captureCancel'),
    captureDownload: document.getElementById('captureDownload')
};

// ===== TIMEZONE UTILITIES =====
class TimezoneUtils {
    static toManila(date) {
        if (!date || isNaN(date.getTime())) return null;
        try {
            return new Date(date.toLocaleString('en-US', { timeZone: CONFIG.TIMEZONE }));
        } catch (error) {
            console.error('Error converting to Manila time:', error);
            return date;
        }
    }

    static nowInManila() {
        return this.toManila(new Date());
    }

    static formatTime(date) {
        if (!date || isNaN(date.getTime())) return '--:--';
        return date.toLocaleTimeString('en-US', { 
            timeZone: CONFIG.TIMEZONE,
            hour: '2-digit',
            minute: '2-digit'
        });
    }
}

// ===== DATE UTILITIES =====
class DateUtils {
    static excelDateToJSDate(excelDate) {
        if (!excelDate) return null;
        try {
            const serial = typeof excelDate === 'string' ? parseFloat(excelDate) : excelDate;
            if (isNaN(serial)) return null;
            
            let adjustedSerial = serial;
            if (serial > 59) adjustedSerial = serial - 1;
            
            const excelEpoch = new Date(Date.UTC(1899, 11, 30));
            const milliseconds = adjustedSerial * 24 * 60 * 60 * 1000;
            const utcDate = new Date(excelEpoch.getTime() + milliseconds);
            
            return utcDate;
        } catch (error) {
            console.error('Error converting Excel date:', excelDate, error);
            return null;
        }
    }

    static isNewSurvey(surveyDateValue) {
        if (!surveyDateValue) return false;
        try {
            const surveyDateUTC = this.excelDateToJSDate(surveyDateValue);
            if (!surveyDateUTC || isNaN(surveyDateUTC.getTime())) return false;
            
            const surveyDateManila = TimezoneUtils.toManila(surveyDateUTC);
            const nowManila = TimezoneUtils.nowInManila();
            
            const timeDiff = nowManila.getTime() - surveyDateManila.getTime();
            const hoursDiff = timeDiff / (1000 * 60 * 60);
            
            return hoursDiff >= 0 && hoursDiff <= CONFIG.NEW_SURVEY_THRESHOLD_HOURS;
        } catch (error) {
            console.error('Error checking if survey is new:', surveyDateValue, error);
            return false;
        }
    }

    static getHoursAgo(surveyDateValue) {
        if (!surveyDateValue) return null;
        try {
            const surveyDateUTC = this.excelDateToJSDate(surveyDateValue);
            if (!surveyDateUTC || isNaN(surveyDateUTC.getTime())) return null;
            
            const surveyDateManila = TimezoneUtils.toManila(surveyDateUTC);
            const nowManila = TimezoneUtils.nowInManila();
            
            const timeDiff = nowManila.getTime() - surveyDateManila.getTime();
            const hoursDiff = timeDiff / (1000 * 60 * 60);
            return hoursDiff;
        } catch (error) {
            console.error('Error calculating hours ago:', surveyDateValue, error);
            return null;
        }
    }

    static formatRelativeTime(surveyDateValue) {
        const hoursAgo = this.getHoursAgo(surveyDateValue);
        if (hoursAgo === null) return '';
        
        if (hoursAgo < 0) return 'Future survey';
        
        if (hoursAgo < 1) {
            const mins = Math.floor(hoursAgo * 60);
            return mins < 1 ? 'Just now' : `${mins} min${mins !== 1 ? 's' : ''} ago`;
        } else if (hoursAgo < 24) {
            const hours = Math.floor(hoursAgo);
            return `${hours} hour${hours !== 1 ? 's' : ''} ago`;
        } else {
            const days = Math.floor(hoursAgo / 24);
            return `${days} day${days !== 1 ? 's' : ''} ago`;
        }
    }

    static formatDate(dateValue, includeTime = false) {
        if (!dateValue || isNaN(dateValue)) return 'N/A';
        
        const date = new Date((dateValue - 25569) * 86400 * 1000);
        const month = String(date.getUTCMonth() + 1).padStart(2, '0');
        const day = String(date.getUTCDate()).padStart(2, '0');
        const year = date.getUTCFullYear();
        const dateStr = `${month}/${day}/${year}`;
        
        if (includeTime) {
            let hours = date.getUTCHours();
            const minutes = String(date.getUTCMinutes()).padStart(2, '0');
            const ampm = hours >= 12 ? 'PM' : 'AM';
            hours = hours % 12 || 12;
            return `${dateStr}, ${hours}:${minutes} ${ampm}`;
        }
        
        return dateStr;
    }
}

// ===== DATA UTILITIES =====
class DataUtils {
    static validateSurveyData(survey) {
        const requiredFields = ['Name', 'NPS Score', 'Conversation ID', 'UID'];
        const missingFields = requiredFields.filter(field => !survey[field]);
        
        if (missingFields.length > 0) {
            console.warn(`Survey missing required fields: ${missingFields.join(', ')}`);
            return false;
        }

        const score = parseInt(survey['NPS Score']);
        if (isNaN(score) || score < 0 || score > 10) {
            console.warn(`Invalid NPS Score: ${survey['NPS Score']}`);
            return false;
        }

        return true;
    }

    static getImageFileName(uid) {
        if (!uid) return null;
        return uid.toString().substring(0, 6).toUpperCase();
    }

    static getNPSCategory(score) {
        const numScore = parseInt(score);
        if (numScore >= 9) return 'Promoter';
        if (numScore >= 7) return 'Passive';
        return 'Detractor';
    }

    static getCategoryClass(score) {
        const category = this.getNPSCategory(score);
        return category.toLowerCase();
    }
}

// ===== IMAGE MANAGER =====
class ImageManager {
    static async getProfilePicture(uid, skipCache = false) {
        const fileName = DataUtils.getImageFileName(uid);
        if (!fileName) return null;
        
        // Check if this image has previously failed
        if (state.failedImages.has(fileName)) {
            console.log(`Skipping failed image: ${fileName}`);
            return null;
        }
        
        if (!skipCache && state.imageCache.has(fileName)) {
            return state.imageCache.get(fileName);
        }
        
        for (const ext of CONFIG.IMG_EXTENSIONS) {
            const imageUrl = `${CONFIG.IMG_FOLDER}${fileName}${ext}`;
            try {
                const exists = await this.testImageExists(imageUrl);
                if (exists) {
                    state.imageCache.set(fileName, imageUrl);
                    return imageUrl;
                }
            } catch (error) {
                console.debug(`Image not found: ${imageUrl}`);
            }
        }
        
        // Mark as failed to avoid future attempts
        state.failedImages.add(fileName);
        return null;
    }

    static testImageExists(url) {
        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous'; // Add CORS header
            
            img.onload = () => {
                // Check if image loaded successfully
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    resolve(true);
                } else {
                    resolve(false);
                }
            };
            
            img.onerror = () => {
                console.debug(`Image failed to load: ${url}`);
                resolve(false);
            };
            
            // Set timeout
            setTimeout(() => {
                if (!img.complete) {
                    console.debug(`Image load timeout: ${url}`);
                    resolve(false);
                }
            }, 2000);
            
            img.src = url;
        });
    }

    static async createProfilePicture(uid, name, forCapture = false) {
        try {
            const imageUrl = await this.getProfilePicture(uid, forCapture);
            
            if (imageUrl) {
                // For capture, use a proxy approach to avoid CORS issues
                if (forCapture) {
                    return `
                        <div class="profile-container">
                            <div class="profile-placeholder">
                                <i class="fas fa-user-circle"></i>
                            </div>
                        </div>
                    `;
                }
                
                return `
                    <div class="profile-container">
                        <img src="${imageUrl}" 
                             alt="Profile picture of ${name}" 
                             class="profile-picture"
                             crossorigin="anonymous"
                             onerror="this.parentElement.innerHTML = this.parentElement.closest('.profile-container').querySelector('.profile-placeholder').outerHTML">
                        <div class="profile-placeholder" style="display: none;">
                            <i class="fas fa-user-circle"></i>
                        </div>
                    </div>
                `;
            } else {
                return `
                    <div class="profile-container">
                        <div class="profile-placeholder">
                            <i class="fas fa-user-circle"></i>
                        </div>
                    </div>
                `;
            }
        } catch (error) {
            console.error('Error creating profile picture:', error);
            return `
                <div class="profile-container">
                    <div class="profile-placeholder">
                        <i class="fas fa-user-circle"></i>
                    </div>
                </div>
            `;
        }
    }
}

// ===== SURVEY MANAGER =====
class SurveyManager {
    static async renderCard(survey, forCapture = false) {
        try {
            const feedback = survey.Feedback && survey.Feedback !== "--" ? survey.Feedback : null;
            const npsCategory = DataUtils.getNPSCategory(survey['NPS Score']);
            const categoryClass = DataUtils.getCategoryClass(survey['NPS Score']);
            const safeName = this.escapeHTML(survey.Name);
            const safeConversationId = this.escapeHTML(survey['Conversation ID']);
            
            const callDate = DateUtils.formatDate(survey['Call Date'], false);
            const surveyDate = DateUtils.formatDate(survey['Survey Date'], true);
            
            const newSurveyBanner = DateUtils.isNewSurvey(survey['Survey Date']) ? this.generateNewSurveyBanner(survey['Survey Date']) : '';
            const profilePicture = await ImageManager.createProfilePicture(survey.UID, survey.Name, forCapture);
            
            // Truncate long feedback for display
            let displayFeedback = feedback;
            if (feedback && feedback.length > 200 && !forCapture) {
                displayFeedback = feedback.substring(0, 200) + '...';
            }
            
            return `
                <div class="card" id="${forCapture ? 'captureCard' : 'currentCard'}" data-survey-id="${survey.UID}">
                    ${newSurveyBanner}
                    
                    <div class="card-header">
                        <div class="header-content">
                            <div class="header-title">
                                <i class="fas fa-chart-line"></i>
                                NPS SURVEY CARD
                            </div>
                            <div class="header-subtitle">Customer Excellence Recognition</div>
                        </div>
                    </div>
                    
                    <div class="card-body">
                        <div class="agent-info">
                            ${profilePicture}
                            <div class="agent-details">
                                <div class="agent-name" title="${safeName}">${safeName}</div>
                                <div class="agent-uid">
                                    <i class="fas fa-id-badge"></i>
                                    ${survey.UID}
                                </div>
                            </div>
                        </div>
                        
                        <div class="score-display">
                            <div class="nps-score">
                                <div class="score-value">${survey['NPS Score']}<span style="font-size: 1.2rem; opacity: 0.8;">/10</span></div>
                                <div class="score-label">NPS Score</div>
                            </div>
                            <div class="score-category">
                                <span class="category-badge ${categoryClass}">${npsCategory}</span>
                            </div>
                        </div>
                        
                        <div class="survey-details">
                            <div class="detail-row">
                                <div class="detail-icon">
                                    <i class="fas fa-comment-dots"></i>
                                </div>
                                <div class="detail-content">
                                    <div class="detail-label">Conversation ID</div>
                                    <div class="detail-value" title="${safeConversationId}">${safeConversationId}</div>
                                </div>
                            </div>
                            <div class="detail-row">
                                <div class="detail-icon">
                                    <i class="fas fa-phone"></i>
                                </div>
                                <div class="detail-content">
                                    <div class="detail-label">Call Date</div>
                                    <div class="detail-value">${callDate}</div>
                                </div>
                            </div>
                            <div class="detail-row">
                                <div class="detail-icon">
                                    <i class="fas fa-calendar-check"></i>
                                </div>
                                <div class="detail-content">
                                    <div class="detail-label">Survey Date</div>
                                    <div class="detail-value">${surveyDate}</div>
                                </div>
                            </div>
                        </div>
                        
                        <div class="feedback-section">
                            <div class="feedback-header">
                                <i class="fas fa-quote-left"></i>
                                Customer Feedback
                            </div>
                            <div class="feedback-content">${displayFeedback ? this.escapeHTML(displayFeedback) : 'No feedback provided'}</div>
                        </div>
                    </div>
                </div>
            `;
        } catch (error) {
            console.error('Error rendering card:', error);
            return `
                <div class="error">
                    <i class="fas fa-exclamation-circle"></i>
                    <p>Error loading survey card</p>
                </div>
            `;
        }
    }

    static generateNewSurveyBanner(surveyDateValue) {
        const relativeTime = DateUtils.formatRelativeTime(surveyDateValue);
        return `
            <div class="new-survey-banner" aria-label="New survey submitted ${relativeTime}">
                <i class="fas fa-bolt badge-icon"></i>
                NEW SURVEY
                <span class="time-ago">${relativeTime}</span>
            </div>
        `;
    }

    static escapeHTML(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    static updateProgressIndicator() {
        elements.currentNum.textContent = state.currentIndex + 1;
        elements.totalNum.textContent = state.surveys.length;
        elements.progressIndicator.style.display = 'flex';
    }

    static async displayCurrentCard() {
        if (state.surveys.length === 0) {
            elements.cardDisplay.innerHTML = `
                <div class="error">
                    <i class="fas fa-exclamation-triangle"></i>
                    <p>No surveys available</p>
                    <small>Refresh to load surveys</small>
                </div>
            `;
            return;
        }
        
        elements.cardDisplay.innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin"></i><span>Loading card...</span></div>';
        
        try {
            const currentSurvey = state.surveys[state.currentIndex];
            const cardHTML = await this.renderCard(currentSurvey, false);
            elements.cardDisplay.innerHTML = cardHTML;
            this.updateProgressIndicator();
            this.updateNavigationButtons();
            this.updateStatusBar();
        } catch (error) {
            console.error('Error rendering card:', error);
            elements.cardDisplay.innerHTML = '<div class="error"><i class="fas fa-exclamation-circle"></i><p>Error loading survey card</p></div>';
        }
    }

    static updateNavigationButtons() {
        elements.prevBtn.disabled = state.surveys.length <= 1;
        elements.nextBtn.disabled = state.surveys.length <= 1;
    }

    static updateStatusBar() {
        elements.lastUpdated.textContent = TimezoneUtils.formatTime(new Date());
        elements.surveyCount.textContent = `${state.surveys.length} Survey${state.surveys.length !== 1 ? 's' : ''}`;
    }

    static async nextCard() {
        if (state.surveys.length === 0) return;
        state.currentIndex = (state.currentIndex + 1) % state.surveys.length;
        await this.displayCurrentCard();
    }

    static async prevCard() {
        if (state.surveys.length === 0) return;
        state.currentIndex = (state.currentIndex - 1 + state.surveys.length) % state.surveys.length;
        await this.displayCurrentCard();
    }
}

// ===== IMAGE CAPTURE MANAGER - FIXED CORS ISSUE =====
class ImageCaptureManager {
    static async captureCard() {
        if (state.isCapturing) {
            console.log('Capture already in progress');
            return;
        }
        
        if (state.surveys.length === 0) {
            alert('No survey to capture');
            return;
        }
        
        state.isCapturing = true;
        
        try {
            // Show overlay immediately
            elements.captureOverlay.style.display = 'flex';
            elements.captureStatus.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Preparing card for capture...</span>';
            elements.captureDownload.disabled = true;
            
            // Get current survey
            const currentSurvey = state.surveys[state.currentIndex];
            
            // Update capture preview
            const captureHTML = await SurveyManager.renderCard(currentSurvey, true);
            elements.capturePreview.innerHTML = captureHTML;
            
            // Create a completely separate DOM for capture to avoid CORS issues
            elements.captureStatus.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Creating capture element...</span>';
            
            // Create a hidden iframe to render the card in a clean environment
            const iframe = document.createElement('iframe');
            iframe.style.cssText = `
                position: absolute;
                width: ${CONFIG.CAPTURE_WIDTH}px;
                height: ${CONFIG.CAPTURE_HEIGHT}px;
                border: none;
                visibility: hidden;
                top: -9999px;
                left: -9999px;
            `;
            document.body.appendChild(iframe);
            
            // Wait for iframe to load
            await new Promise(resolve => {
                iframe.onload = resolve;
                iframe.src = 'about:blank';
            });
            
            const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
            
            // Inject styles and HTML
            iframeDoc.open();
            iframeDoc.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <style>
                        ${this.getCaptureStyles()}
                    </style>
                    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
                </head>
                <body>
                    ${captureHTML}
                </body>
                </html>
            `);
            iframeDoc.close();
            
            // Wait for content to render
            await new Promise(resolve => setTimeout(resolve, 500));
            
            // Capture with html2canvas - using the iframe's body
            elements.captureStatus.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Capturing high-quality image...</span>';
            
            const canvas = await html2canvas(iframeDoc.body, {
                backgroundColor: '#1E293B',
                scale: 3, // High quality
                useCORS: true,
                logging: false,
                allowTaint: false, // Important: set to false to avoid tainted canvas
                foreignObjectRendering: true,
                width: CONFIG.CAPTURE_WIDTH,
                height: CONFIG.CAPTURE_HEIGHT,
                onclone: (clonedDoc, element) => {
                    // Ensure all styles are applied
                    const card = clonedDoc.querySelector('.card');
                    if (card) {
                        card.style.width = `${CONFIG.CAPTURE_WIDTH}px`;
                        card.style.height = `${CONFIG.CAPTURE_HEIGHT}px`;
                    }
                }
            });
            
            // Remove iframe
            document.body.removeChild(iframe);
            
            // Convert to blob
            elements.captureStatus.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Processing image data...</span>';
            
            const blob = await new Promise((resolve, reject) => {
                try {
                    canvas.toBlob((blob) => {
                        if (blob) {
                            resolve(blob);
                        } else {
                            reject(new Error('Canvas toBlob returned null'));
                        }
                    }, 'image/png', 1.0);
                } catch (error) {
                    reject(error);
                }
            });
            
            if (!blob) {
                throw new Error('Failed to create image blob');
            }
            
            state.currentCaptureData = {
                blob: blob,
                url: URL.createObjectURL(blob),
                survey: currentSurvey
            };
            
            // Update preview with actual captured image
            const img = new Image();
            img.onload = () => {
                // Replace the preview with the captured image
                elements.capturePreview.innerHTML = '';
                const imgContainer = document.createElement('div');
                imgContainer.style.cssText = `
                    width: 100%;
                    height: 100%;
                    background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.05));
                    backdrop-filter: blur(20px);
                    border-radius: 20px;
                    border: 2px solid rgba(255, 215, 0, 0.2);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                    position: relative;
                `;
                
                // Add the gold border effect
                const borderEffect = document.createElement('div');
                borderEffect.style.cssText = `
                    position: absolute;
                    inset: -2px;
                    border-radius: 22px;
                    padding: 2px;
                    background: linear-gradient(45deg, #FFD700, #9C27B0, #2196F3);
                    background-size: 300% 300%;
                    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
                    -webkit-mask-composite: xor;
                    mask-composite: exclude;
                    animation: borderGlow 3s ease-in-out infinite;
                    z-index: -1;
                `;
                imgContainer.appendChild(borderEffect);
                
                img.style.cssText = `
                    width: 100%;
                    height: 100%;
                    object-fit: contain;
                    border-radius: 18px;
                `;
                imgContainer.appendChild(img);
                elements.capturePreview.appendChild(imgContainer);
                
                // Add border animation styles
                const style = document.createElement('style');
                style.textContent = `
                    @keyframes borderGlow {
                        0%, 100% { background-position: 0% 50%; opacity: 0.8; }
                        50% { background-position: 100% 50%; opacity: 1; }
                    }
                `;
                elements.capturePreview.appendChild(style);
                
                elements.captureStatus.innerHTML = '<i class="fas fa-check-circle" style="color: #4CAF50;"></i><span>Image ready for download</span>';
                elements.captureDownload.disabled = false;
                state.isCapturing = false;
            };
            img.onerror = () => {
                throw new Error('Failed to load captured image');
            };
            img.src = state.currentCaptureData.url;
            
        } catch (error) {
            console.error('Error capturing card:', error);
            elements.captureStatus.innerHTML = `<i class="fas fa-exclamation-circle" style="color: #F44336;"></i><span>Error: ${error.message}</span>`;
            state.currentCaptureData = null;
            state.isCapturing = false;
            elements.captureDownload.disabled = true;
            
            // Show error for 3 seconds then reset
            setTimeout(() => {
                if (elements.captureOverlay.style.display === 'flex') {
                    elements.captureStatus.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Ready to capture</span>';
                }
            }, 3000);
        }
    }
    
    static getCaptureStyles() {
        return `
            * {
                margin: 0;
                padding: 0;
                box-sizing: border-box;
            }
            
            body {
                font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                background: transparent;
                color: #FFFFFF;
                display: flex;
                justify-content: center;
                align-items: center;
                height: 100vh;
                margin: 0;
                padding: 20px;
            }
            
            .card {
                width: ${CONFIG.CAPTURE_WIDTH}px;
                height: ${CONFIG.CAPTURE_HEIGHT}px;
                background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.05));
                backdrop-filter: blur(20px);
                border-radius: 20px;
                border: 2px solid rgba(255, 215, 0, 0.2);
                box-shadow: 
                    0 8px 32px rgba(0, 0, 0, 0.2),
                    inset 0 0 50px rgba(255, 215, 0, 0.1);
                overflow: hidden;
                position: relative;
                display: flex;
                flex-direction: column;
            }
            
            /* Gold Border Effect */
            .card::before {
                content: '';
                position: absolute;
                inset: -2px;
                border-radius: 22px;
                padding: 2px;
                background: linear-gradient(45deg, #FFD700, #9C27B0, #2196F3);
                background-size: 300% 300%;
                -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
                -webkit-mask-composite: xor;
                mask-composite: exclude;
                animation: borderGlow 3s ease-in-out infinite;
                z-index: -1;
            }
            
            @keyframes borderGlow {
                0%, 100% { background-position: 0% 50%; opacity: 0.8; }
                50% { background-position: 100% 50%; opacity: 1; }
            }
            
            /* Rest of the card styles from the main CSS */
            .card-header {
                padding: 15px 20px;
                background: linear-gradient(135deg, rgba(156, 39, 176, 0.3), rgba(33, 150, 243, 0.3));
                border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                position: relative;
                overflow: hidden;
                flex-shrink: 0;
            }
            
            .header-content {
                position: relative;
                z-index: 2;
            }
            
            .header-title {
                font-family: 'Montserrat', sans-serif;
                font-size: 0.9rem;
                font-weight: 700;
                color: #FFF9C4;
                text-transform: uppercase;
                letter-spacing: 0.1em;
                display: flex;
                align-items: center;
                gap: 8px;
                margin-bottom: 2px;
            }
            
            .header-title i {
                color: #FFD700;
            }
            
            .header-subtitle {
                font-size: 0.8rem;
                color: rgba(255, 255, 255, 0.8);
                font-weight: 500;
            }
            
            .card-body {
                padding: 20px;
                display: flex;
                flex-direction: column;
                gap: 16px;
                flex: 1;
                overflow: hidden;
                min-height: 0;
            }
            
            .agent-info {
                display: flex;
                align-items: center;
                gap: 15px;
                flex-shrink: 0;
            }
            
            .profile-container {
                width: 70px;
                height: 70px;
                border-radius: 50%;
                border: 3px solid #FFD700;
                padding: 3px;
                background: white;
                box-shadow: 0 6px 20px rgba(255, 215, 0, 0.3);
                flex-shrink: 0;
                position: relative;
                overflow: hidden;
            }
            
            .profile-placeholder {
                width: 100%;
                height: 100%;
                border-radius: 50%;
                background: linear-gradient(135deg, #FFD700, #9C27B0);
                display: flex;
                align-items: center;
                justify-content: center;
                color: white;
                font-size: 1.8rem;
            }
            
            .agent-details {
                flex: 1;
                min-width: 0;
            }
            
            .agent-name {
                font-size: 1.3rem;
                font-weight: 700;
                color: #FFFFFF;
                margin-bottom: 4px;
                line-height: 1.2;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            
            .agent-uid {
                font-size: 0.8rem;
                color: #FFD700;
                font-weight: 600;
                display: flex;
                align-items: center;
                gap: 5px;
                background: rgba(255, 215, 0, 0.1);
                padding: 4px 10px;
                border-radius: 20px;
                width: fit-content;
            }
            
            .score-display {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                background: rgba(255, 255, 255, 0.05);
                padding: 12px 15px;
                border-radius: 12px;
                border: 1px solid rgba(255, 215, 0, 0.2);
                flex-shrink: 0;
            }
            
            .nps-score {
                text-align: center;
                flex: 1;
            }
            
            .score-value {
                font-family: 'Montserrat', sans-serif;
                font-size: 2.2rem;
                font-weight: 800;
                background: linear-gradient(135deg, #FFD700, #FFC107, #FF9800);
                -webkit-background-clip: text;
                -webkit-text-fill-color: transparent;
                background-clip: text;
                line-height: 1;
                margin-bottom: 2px;
            }
            
            .score-label {
                font-size: 0.8rem;
                color: #CBD5E1;
                text-transform: uppercase;
                letter-spacing: 0.05em;
            }
            
            .score-category {
                text-align: center;
                flex: 1;
            }
            
            .category-badge {
                display: inline-block;
                padding: 6px 15px;
                border-radius: 50px;
                font-weight: 700;
                font-size: 0.8rem;
                letter-spacing: 0.05em;
            }
            
            .category-badge.promoter {
                background: linear-gradient(135deg, #4CAF50, #8BC34A);
                color: white;
            }
            
            .category-badge.passive {
                background: linear-gradient(135deg, #FF9800, #FFC107);
                color: white;
            }
            
            .category-badge.detractor {
                background: linear-gradient(135deg, #F44336, #E91E63);
                color: white;
            }
            
            .survey-details {
                background: rgba(255, 255, 255, 0.05);
                padding: 15px;
                border-radius: 12px;
                border: 1px solid rgba(255, 255, 255, 0.1);
                flex-shrink: 0;
            }
            
            .detail-row {
                display: flex;
                align-items: center;
                gap: 10px;
                margin-bottom: 12px;
                padding-bottom: 12px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            }
            
            .detail-row:last-child {
                margin-bottom: 0;
                padding-bottom: 0;
                border-bottom: none;
            }
            
            .detail-icon {
                width: 28px;
                height: 28px;
                border-radius: 8px;
                background: rgba(255, 215, 0, 0.1);
                display: flex;
                align-items: center;
                justify-content: center;
                color: #FFD700;
                flex-shrink: 0;
            }
            
            .detail-content {
                flex: 1;
                min-width: 0;
            }
            
            .detail-label {
                font-size: 0.75rem;
                color: #94A3B8;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                margin-bottom: 2px;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            
            .detail-value {
                font-size: 0.9rem;
                color: #FFFFFF;
                font-weight: 600;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            
            .feedback-section {
                background: rgba(255, 255, 255, 0.05);
                padding: 15px;
                border-radius: 12px;
                border: 1px solid rgba(255, 255, 255, 0.1);
                flex: 1;
                min-height: 80px;
                overflow: hidden;
                display: flex;
                flex-direction: column;
            }
            
            .feedback-header {
                display: flex;
                align-items: center;
                gap: 8px;
                margin-bottom: 8px;
                color: #FFD700;
                font-size: 0.8rem;
                font-weight: 600;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                flex-shrink: 0;
            }
            
            .feedback-content {
                font-size: 0.9rem;
                line-height: 1.4;
                color: #CBD5E1;
                font-style: italic;
                overflow-y: auto;
                flex: 1;
                padding-right: 5px;
                max-height: 100px;
            }
            
            .new-survey-banner {
                position: absolute;
                top: 15px;
                right: 15px;
                background: linear-gradient(135deg, #FFD700, #FF9800);
                color: #1E293B;
                padding: 8px 16px;
                border-radius: 50px;
                font-size: 0.7rem;
                font-weight: 800;
                letter-spacing: 0.05em;
                text-transform: uppercase;
                z-index: 10;
                display: flex;
                align-items: center;
                gap: 6px;
                box-shadow: 0 4px 20px rgba(255, 152, 0, 0.3);
                animation: bannerPulse 2s ease-in-out infinite;
            }
            
            @keyframes bannerPulse {
                0%, 100% { transform: scale(1); box-shadow: 0 4px 20px rgba(255, 152, 0, 0.3); }
                50% { transform: scale(1.05); box-shadow: 0 6px 30px rgba(255, 152, 0, 0.4); }
            }
        `;
    }
    
    static downloadImage() {
        if (!state.currentCaptureData || !state.currentCaptureData.blob) {
            console.error('No image data to download');
            return;
        }
        
        try {
            const survey = state.currentCaptureData.survey;
            const sanitizedName = survey.Name.replace(/[^a-z0-9]/gi, '_').substring(0, 50);
            const fileName = `NPS_Card_${sanitizedName}_${survey.UID}_${Date.now()}.png`;
            
            const a = document.createElement('a');
            a.href = state.currentCaptureData.url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            // Show success message
            elements.captureStatus.innerHTML = '<i class="fas fa-check-circle" style="color: #4CAF50;"></i><span>Image downloaded successfully!</span>';
            
            // Close overlay after 1.5 seconds
            setTimeout(() => {
                this.closeCaptureOverlay();
            }, 1500);
            
        } catch (error) {
            console.error('Error downloading image:', error);
            elements.captureStatus.innerHTML = `<i class="fas fa-exclamation-circle" style="color: #F44336;"></i><span>Download failed: ${error.message}</span>`;
        }
    }
    
    static closeCaptureOverlay() {
        elements.captureOverlay.style.display = 'none';
        elements.capturePreview.innerHTML = '';
        elements.captureStatus.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Ready to capture</span>';
        elements.captureDownload.disabled = true;
        
        // Clean up object URL
        if (state.currentCaptureData?.url) {
            URL.revokeObjectURL(state.currentCaptureData.url);
        }
        
        state.currentCaptureData = null;
        state.isCapturing = false;
    }
}

// ===== API SERVICE =====
class ApiService {
    static async fetchWithRetry(url, options = {}, retries = CONFIG.MAX_RETRIES) {
        for (let i = 0; i < retries; i++) {
            try {
                const response = await fetch(url, options);
                if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
                return await response.json();
            } catch (error) {
                if (i === retries - 1) throw error;
                console.warn(`Retry ${i + 1}/${retries} after error:`, error.message);
                await new Promise(resolve => setTimeout(resolve, CONFIG.RETRY_DELAY * (i + 1)));
            }
        }
    }

    static parseSurveyData(data) {
        let surveys = [];
        if (data.body && Array.isArray(data.body)) surveys = data.body;
        else if (Array.isArray(data)) surveys = data;
        else if (data.value && Array.isArray(data.value)) surveys = data.value;
        else if (data.surveys && Array.isArray(data.surveys)) surveys = data.surveys;
        else if (typeof data === 'object') surveys = [data];
        return surveys;
    }

    static async fetchSurveys() {
        if (state.isFetching) return;
        
        state.isFetching = true;
        elements.cardDisplay.innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin"></i><span>Loading surveys...</span></div>';
        
        try {
            const data = await this.fetchWithRetry(CONFIG.POWER_AUTOMATE_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            
            console.log('API Response received');
            
            const parsedSurveys = this.parseSurveyData(data);
            const validSurveys = parsedSurveys.filter(DataUtils.validateSurveyData);
            
            if (validSurveys.length === 0) throw new Error('No valid survey data found');
            
            validSurveys.sort((a, b) => {
                const dateA = DateUtils.excelDateToJSDate(a['Survey Date']);
                const dateB = DateUtils.excelDateToJSDate(b['Survey Date']);
                if (!dateA || !dateB) return 0;
                return dateB.getTime() - dateA.getTime();
            });
            
            state.imageCache.clear();
            state.failedImages.clear();
            state.surveys = validSurveys;
            state.currentIndex = 0;
            
            console.log(`Loaded ${validSurveys.length} surveys`);
            
            await SurveyManager.displayCurrentCard();
            CarouselManager.start();
            
            return validSurveys;
        } catch (error) {
            console.error('Error fetching surveys:', error);
            elements.cardDisplay.innerHTML = `
                <div class="error">
                    <i class="fas fa-exclamation-triangle"></i>
                    <p>Error loading surveys</p>
                    <small>${error.message}</small>
                </div>
            `;
            throw error;
        } finally {
            state.isFetching = false;
        }
    }
}

// ===== CAROUSEL MANAGER =====
class CarouselManager {
    static start() {
        if (state.intervalId) clearInterval(state.intervalId);
        state.intervalId = setInterval(async () => {
            if (!state.isPaused && state.surveys.length > 0) {
                await SurveyManager.nextCard();
            }
        }, CONFIG.CAROUSEL_INTERVAL);
    }

    static stop() {
        if (state.intervalId) {
            clearInterval(state.intervalId);
            state.intervalId = null;
        }
    }

    static togglePause() {
        state.isPaused = !state.isPaused;
        if (state.isPaused) {
            elements.pauseBtn.innerHTML = '<i class="fas fa-play"></i>';
            elements.pauseBtn.style.background = 'linear-gradient(135deg, #4CAF50, #8BC34A)';
        } else {
            elements.pauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
            elements.pauseBtn.style.background = 'linear-gradient(135deg, #FFD700, #FF9800)';
            this.start();
        }
    }
}

// ===== KIOSK MODE =====
class KioskMode {
    constructor() {
        this.inactivityTimeout = null;
        this.inactivityDelay = CONFIG.KIOSK_INACTIVITY_DELAY;
        this.isKioskActive = false;
    }
    
    initialize() {
        this.initializeActivityListeners();
        this.startInactivityTimer();
        
        document.addEventListener('fullscreenchange', () => this.onFullscreenChange());
        document.addEventListener('webkitfullscreenchange', () => this.onFullscreenChange());
        
        console.log('Kiosk mode initialized');
    }
    
    initializeActivityListeners() {
        const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'];
        events.forEach(event => {
            document.addEventListener(event, () => this.onActivity(), { passive: true });
        });
    }
    
    onActivity() {
        if (this.isKioskActive) this.exitKioskMode();
        this.startInactivityTimer();
    }
    
    startInactivityTimer() {
        if (this.inactivityTimeout) clearTimeout(this.inactivityTimeout);
        this.inactivityTimeout = setTimeout(() => {
            this.enterKioskMode();
        }, this.inactivityDelay);
    }
    
    enterKioskMode() {
        if (this.isKioskActive) return;
        document.body.classList.add('kiosk-mode');
        this.isKioskActive = true;
        console.log('Entered kiosk mode');
    }
    
    exitKioskMode() {
        if (!this.isKioskActive) return;
        document.body.classList.remove('kiosk-mode');
        this.isKioskActive = false;
        console.log('Exited kiosk mode');
    }
    
    async toggleFullscreen() {
        try {
            if (document.fullscreenElement || document.webkitFullscreenElement) {
                if (document.exitFullscreen) await document.exitFullscreen();
                else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
            } else {
                const elem = document.documentElement;
                if (elem.requestFullscreen) await elem.requestFullscreen();
                else if (elem.webkitRequestFullscreen) await elem.webkitRequestFullscreen();
            }
        } catch (error) {
            console.error('Fullscreen error:', error);
        }
    }
    
    onFullscreenChange() {
        const isFullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement);
        if (elements.fullscreenBtn) {
            elements.fullscreenBtn.innerHTML = isFullscreen 
                ? '<i class="fas fa-compress"></i>'
                : '<i class="fas fa-expand"></i>';
        }
    }
}

const kioskMode = new KioskMode();

// ===== EVENT HANDLERS =====
class EventHandlers {
    static initialize() {
        // Navigation
        elements.prevBtn.addEventListener('click', async () => {
            await SurveyManager.prevCard();
            if (!state.isPaused) CarouselManager.start();
        });

        elements.nextBtn.addEventListener('click', async () => {
            await SurveyManager.nextCard();
            if (!state.isPaused) CarouselManager.start();
        });

        // Pause/Resume
        elements.pauseBtn.addEventListener('click', () => {
            CarouselManager.togglePause();
        });

        // Save/Image Capture - PRIORITY FIX
        elements.saveBtn.addEventListener('click', async () => {
            console.log('Save button clicked');
            await ImageCaptureManager.captureCard();
        });

        // Fullscreen
        elements.fullscreenBtn.addEventListener('click', () => {
            kioskMode.toggleFullscreen();
        });

        // Refresh
        elements.refreshBtn.addEventListener('click', async () => {
            if (state.isFetching) return;
            
            elements.refreshBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
            elements.refreshBtn.style.pointerEvents = 'none';
            
            try {
                await ApiService.fetchSurveys();
                elements.refreshBtn.innerHTML = '<i class="fas fa-check"></i>';
            } catch (error) {
                elements.refreshBtn.innerHTML = '<i class="fas fa-times"></i>';
            } finally {
                setTimeout(() => {
                    elements.refreshBtn.innerHTML = '<i class="fas fa-sync-alt"></i>';
                    elements.refreshBtn.style.pointerEvents = 'auto';
                }, 2000);
            }
        });

        // Capture overlay events
        elements.captureClose.addEventListener('click', () => {
            ImageCaptureManager.closeCaptureOverlay();
        });

        elements.captureCancel.addEventListener('click', () => {
            ImageCaptureManager.closeCaptureOverlay();
        });

        elements.captureDownload.addEventListener('click', () => {
            ImageCaptureManager.downloadImage();
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            
            switch (e.key.toLowerCase()) {
                case 'arrowleft':
                    elements.prevBtn.click();
                    break;
                case 'arrowright':
                    elements.nextBtn.click();
                    break;
                case ' ':
                case 'spacebar':
                    elements.pauseBtn.click();
                    e.preventDefault();
                    break;
                case 'f':
                    kioskMode.toggleFullscreen();
                    break;
                case 's':
                    elements.saveBtn.click();
                    break;
                case 'r':
                    if (!state.isFetching) elements.refreshBtn.click();
                    break;
                case 'escape':
                    if (elements.captureOverlay.style.display === 'flex') {
                        ImageCaptureManager.closeCaptureOverlay();
                    }
                    break;
            }
        });

        // Close capture overlay when clicking outside
        elements.captureOverlay.addEventListener('click', (e) => {
            if (e.target === elements.captureOverlay) {
                ImageCaptureManager.closeCaptureOverlay();
            }
        });
    }
}

// ===== APPLICATION =====
class App {
    static async initialize() {
        console.log('=== CELEBRATORY NPS DASHBOARD INITIALIZATION ===');
        
        try {
            EventHandlers.initialize();
            kioskMode.initialize();
            
            elements.titleSection.style.display = 'block';
            
            console.log(`Timezone: ${CONFIG.TIMEZONE}`);
            console.log(`Current Manila Time: ${TimezoneUtils.nowInManila()}`);
            
            // Start periodic status updates
            setInterval(() => {
                SurveyManager.updateStatusBar();
            }, 60000);
            
            // Initialize with data
            await ApiService.fetchSurveys();
            
            // Add click handler for images to retry if they fail to load
            document.addEventListener('click', (e) => {
                if (e.target.classList.contains('profile-picture') && e.target.src.includes('Default.jpg')) {
                    const uid = e.target.closest('.card')?.dataset?.surveyId;
                    if (uid) {
                        // Retry loading the profile picture
                        state.imageCache.delete(uid.substring(0, 6).toUpperCase());
                        state.failedImages.delete(uid.substring(0, 6).toUpperCase());
                    }
                }
            });
            
        } catch (error) {
            console.error('Failed to initialize app:', error);
            elements.cardDisplay.innerHTML = `
                <div class="error">
                    <i class="fas fa-exclamation-triangle"></i>
                    <p>Initialization failed</p>
                    <small>${error.message}</small>
                    <br>
                    <button onclick="location.reload()" style="margin-top: 10px; padding: 8px 16px; background: var(--gold-primary); border: none; border-radius: 4px; cursor: pointer;">
                        Retry Loading
                    </button>
                </div>
            `;
        }
    }
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    App.initialize();
});

// Export for debugging
window.NPSDashboard = {
    state,
    elements,
    captureImage: ImageCaptureManager.captureCard,
    refreshData: ApiService.fetchSurveys
};