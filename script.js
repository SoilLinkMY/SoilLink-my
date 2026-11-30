/* =====================================================
   SOILLINK MY
   =====================================================

   STEP 1 (for shared cloud listings):
   Create a free Firebase project, enable Firestore, then paste
   your web app config below. Until you do, the site runs in
   "demo mode" and saves data only in the visitor's own browser.
===================================================== */


const FIREBASE_CONFIG = {
    apiKey: "AIzaSyCinF-gPRC7_BWsKiYgmT0q26-DqckyzyA",
    authDomain: "soillink-my.firebaseapp.com",
    projectId: "soillink-my",
    storageBucket: "soillink-my.firebasestorage.app",
    messagingSenderId: "38631843747",
    appId: "1:38631843747:web:f8c14b50c75de175c7dc16",
    measurementId: "G-5GTR1VLGRK"
};


// Delivery estimate settings (change to match your real operations)
const LORRY_CAPACITY_M3 = 10;   // soil per lorry trip
const PREP_MINUTES      = 60;   // processing / confirmation time
const LOAD_MIN_PER_TRIP = 15;   // loading time per lorry
const MAX_LOAD_MINUTES  = 240;  // loading time cap (multiple lorries work in parallel)
const TRAVEL_MINUTES    = 45;   // average travel time within a district

const CLOUD_ENABLED =
    typeof firebase !== "undefined" &&
    FIREBASE_CONFIG.apiKey !== "YOUR_API_KEY";


/* =====================================================
   LOCATION DATA (State -> Districts / Cities)
   Add or remove names freely.
===================================================== */

const MALAYSIA = {
    "Johor": ["Johor Bahru", "Iskandar Puteri", "Pasir Gudang", "Batu Pahat", "Muar", "Kluang", "Segamat", "Kulai", "Pontian"],
    "Kedah": ["Alor Setar", "Sungai Petani", "Kulim", "Langkawi", "Baling", "Jitra"],
    "Kelantan": ["Kota Bharu", "Pasir Mas", "Tanah Merah", "Machang", "Gua Musang"],
    "Melaka": ["Melaka Tengah", "Alor Gajah", "Jasin", "Ayer Keroh"],
    "Negeri Sembilan": ["Seremban", "Nilai", "Port Dickson", "Rembau", "Jempol"],
    "Pahang": ["Kuantan", "Temerloh", "Bentong", "Raub", "Cameron Highlands", "Pekan"],
    "Perak": ["Ipoh", "Taiping", "Teluk Intan", "Sitiawan", "Kampar", "Lumut"],
    "Perlis": ["Kangar", "Arau", "Padang Besar"],
    "Pulau Pinang": ["George Town", "Butterworth", "Bayan Lepas", "Bukit Mertajam", "Seberang Perai"],
    "Sabah": ["Kota Kinabalu", "Sandakan", "Tawau", "Lahad Datu", "Keningau"],
    "Sarawak": ["Kuching", "Miri", "Sibu", "Bintulu", "Sri Aman"],
    "Selangor": ["Shah Alam", "Klang", "Petaling Jaya", "Subang Jaya", "Puchong", "Kajang", "Bangi", "Rawang", "Sepang", "Banting", "Kuala Selangor", "Sabak Bernam", "Hulu Selangor", "Ampang"],
    "Terengganu": ["Kuala Terengganu", "Kemaman", "Dungun", "Marang", "Besut"],
    "Kuala Lumpur": ["Kuala Lumpur"],
    "Putrajaya": ["Putrajaya"],
    "Labuan": ["Labuan"]
};


/* =====================================================
   HELPERS
===================================================== */

function esc(text) {
    return String(text).replace(/[&<>"']/g, function(c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
}

function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function fmtQty(n) {
    return Number(n).toLocaleString("en-MY", { maximumFractionDigits: 2 });
}

function fmtDate(ms) {
    return new Date(ms).toLocaleString("en-MY", {
        weekday: "short", day: "numeric", month: "short",
        year: "numeric", hour: "numeric", minute: "2-digit"
    });
}

function round2(n) {
    return Math.round(n * 100) / 100;
}

// Anonymous ID so each browser can find its own requests (no login needed)
function getClientId() {
    let id = localStorage.getItem("soilClientId");
    if (!id) {
        id = uid();
        localStorage.setItem("soilClientId", id);
    }
    return id;
}

const clientId = getClientId();

// Estimated delivery time in milliseconds for a given quantity
function estimateMs(qty) {
    const trips = Math.max(1, Math.ceil(qty / LORRY_CAPACITY_M3));
    const loading = Math.min(trips * LOAD_MIN_PER_TRIP, MAX_LOAD_MINUTES);
    return (PREP_MINUTES + loading + TRAVEL_MINUTES) * 60000;
}

function toast(title, message, type) {
    const box = document.createElement("div");
    box.className = "toast " + (type || "");
    box.innerHTML = "<strong>" + esc(title) + "</strong>" + esc(message);
    document.getElementById("toastContainer").appendChild(box);
    setTimeout(function() { box.remove(); }, 7000);
}


/* =====================================================
   DATA LAYER
   Two versions with the same functions:
   - Cloud (Firebase Firestore): shared across all devices
   - Local (browser only): demo fallback
===================================================== */


function createCloudStore() {

    firebase.initializeApp(FIREBASE_CONFIG);

    const fs = firebase.firestore();
    const auth = firebase.auth();

    // Sign in anonymously before allowing database changes
    const authReady = auth.signInAnonymously()
        .then(function() {
            console.log("SoilLink connected to Firebase!");
        })
        .catch(function(error) {
            console.error("Firebase authentication error:", error);
            toast(
                "Authentication problem",
                "Please check Firebase Anonymous Authentication settings.",
                "error"
            );
            throw error;
        });


    return {
        mode: "cloud",

        subscribeListings: function(cb) {
            fs.collection("listings").onSnapshot(function(snap) {
                cb(snap.docs.map(function(d) {
                    return Object.assign({ id: d.id }, d.data());
                }));
            }, function(err) {
                console.error(err);
                toast("Connection problem", "Could not load listings from the cloud.", "error");
            });
        },

        subscribeRequests: function(id, cb) {
            fs.collection("requests").where("clientId", "==", id).onSnapshot(function(snap) {
                cb(snap.docs.map(function(d) {
                    return Object.assign({ id: d.id }, d.data());
                }));
            }, function(err) {
                console.error(err);
            });
        },

        addListing: async function(listing) {
           await authReady;
           
           await fs.collection("listings").add(
                Object.assign({}, listing, { createdAt: Date.now() })
            );
        },

        // Takes soil from a listing and creates the request in ONE safe step,
        // so two people can never take the same soil at the same time.
        reserve: async function(listingId, qty, requestData) {
            await authReady;
            const listingRef = fs.collection("listings").doc(listingId);
            const requestRef = fs.collection("requests").doc();

            await fs.runTransaction(async function(tx) {

                const snap = await tx.get(listingRef);

                if (!snap.exists) {
                    throw new Error("Sorry, this soil is no longer available.");
                }

                const available = snap.data().quantity;

                if (qty > available) {
                    throw new Error("Only " + fmtQty(available) + " m³ is left. Please lower the quantity.");
                }

                const remaining = round2(available - qty);

                if (remaining <= 0) {
                    tx.delete(listingRef);                       // sold out -> remove listing
                } else {
                    tx.update(listingRef, { quantity: remaining }); // keep the leftover listed
                }

                tx.set(requestRef, Object.assign({}, requestData, { listingId: listingId }));
            });
        },

        updateRequest: async function(id, patch) {
           await authReady;
            await fs.collection("requests").doc(id).update(patch);
        }
    };
}


function createLocalStore() {

    const LKEY = "soilListingsV2";
    const RKEY = "soilRequestsV2";

    const seed = [
        { id: uid(), project: "Residential Development", state: "Selangor", district: "Shah Alam", location: "Seksyen 7", type: "Fill Soil", quantity: 500, description: "Suitable for general filling works." },
        { id: uid(), project: "Road Construction Project", state: "Selangor", district: "Shah Alam", location: "Jalan Kebun", type: "Sandy Soil", quantity: 300, description: "Excavated sandy soil available." },
        { id: uid(), project: "Commercial Building", state: "Selangor", district: "Subang Jaya", location: "USJ 1", type: "Clay", quantity: 200, description: "Clay soil from excavation works." },
        { id: uid(), project: "Housing Phase 2", state: "Selangor", district: "Shah Alam", location: "Seksyen 13", type: "Topsoil", quantity: 150, description: "Clean topsoil, good for landscaping." }
    ];

    let listings = JSON.parse(localStorage.getItem(LKEY) || "null") || seed;
    let requests = JSON.parse(localStorage.getItem(RKEY) || "null") || [];

    const listingSubs = [];
    const requestSubs = [];

    function save() {
        localStorage.setItem(LKEY, JSON.stringify(listings));
        localStorage.setItem(RKEY, JSON.stringify(requests));
        notify();
    }

    function notify() {
        listingSubs.forEach(function(cb) { cb(listings.slice()); });
        requestSubs.forEach(function(s) {
            s.cb(requests.filter(function(r) { return r.clientId === s.id; }));
        });
    }

    // Keep several tabs of the same browser in sync
    window.addEventListener("storage", function(e) {
        if (e.key === LKEY || e.key === RKEY) {
            listings = JSON.parse(localStorage.getItem(LKEY) || "[]");
            requests = JSON.parse(localStorage.getItem(RKEY) || "[]");
            notify();
        }
    });

    return {
        mode: "local",

        subscribeListings: function(cb) {
            listingSubs.push(cb);
            cb(listings.slice());
        },

        subscribeRequests: function(id, cb) {
            requestSubs.push({ id: id, cb: cb });
            cb(requests.filter(function(r) { return r.clientId === id; }));
        },

        addListing: async function(listing) {
            listings.push(Object.assign({ id: uid(), createdAt: Date.now() }, listing));
            save();
        },

        reserve: async function(listingId, qty, requestData) {

            const index = listings.findIndex(function(l) { return l.id === listingId; });

            if (index === -1) {
                throw new Error("Sorry, this soil is no longer available.");
            }

            const available = listings[index].quantity;

            if (qty > available) {
                throw new Error("Only " + fmtQty(available) + " m³ is left. Please lower the quantity.");
            }

            const remaining = round2(available - qty);

            if (remaining <= 0) {
                listings.splice(index, 1);          // sold out -> remove listing
            } else {
                listings[index].quantity = remaining; // keep the leftover listed
            }

            requests.push(Object.assign({ id: uid(), listingId: listingId }, requestData));
            save();
        },

        updateRequest: async function(id, patch) {
            const r = requests.find(function(x) { return x.id === id; });
            if (r) {
                Object.assign(r, patch);
                save();
            }
        }
    };
}

const store = CLOUD_ENABLED ? createCloudStore() : createLocalStore();

if (!CLOUD_ENABLED) {
    const banner = document.getElementById("modeBanner");
    banner.textContent =
        "Demo mode: listings are saved only in this browser. " +
        "Connect Firebase in script.js so everyone can see each other's listings.";
    banner.classList.add("show");
}


/* =====================================================
   STATE / DISTRICT DROPDOWNS
===================================================== */

function setupLocationSelects(stateId, districtId) {

    const stateEl = document.getElementById(stateId);
    const districtEl = document.getElementById(districtId);

    Object.keys(MALAYSIA).forEach(function(state) {
        stateEl.innerHTML += '<option value="' + esc(state) + '">' + esc(state) + "</option>";
    });

    stateEl.addEventListener("change", function() {

        districtEl.innerHTML = '<option value="">Select district / city</option>';

        const districts = MALAYSIA[stateEl.value] || [];

        districts.forEach(function(d) {
            districtEl.innerHTML += '<option value="' + esc(d) + '">' + esc(d) + "</option>";
        });

        districtEl.disabled = districts.length === 0;
    });
}

setupLocationSelects("searchState", "searchDistrict");
setupLocationSelects("listState", "listDistrict");


/* =====================================================
   SEARCH + DISPLAY LISTINGS
===================================================== */

let allListings = [];
let activeSearch = null;   // null = nothing searched yet, otherwise the filter

function renderResults() {

    const results = document.getElementById("soilResults");
    const info = document.getElementById("searchInfo");

    if (!activeSearch) {
        info.textContent = "";
        results.innerHTML =
            '<div class="empty-state">Choose your <strong>state</strong>, <strong>district</strong> ' +
            "and <strong>delivery location</strong>, then press Search to see available soil.</div>";
        return;
    }

    let list = allListings.slice();

    if (!activeSearch.all) {
        list = list.filter(function(soil) {
            return soil.state === activeSearch.state &&
                   soil.district === activeSearch.district &&
                   (activeSearch.type === "" || soil.type === activeSearch.type) &&
                   soil.quantity >= activeSearch.qty;
        });
        info.textContent =
            list.length + " soil listing(s) in " + activeSearch.district + ", " +
            activeSearch.state + " — delivering to " + activeSearch.address;
    } else {
        info.textContent = list.length + " soil listing(s) across Malaysia";
    }

    if (list.length === 0) {
        results.innerHTML = '<div class="empty-state">No matching soil found.</div>';
        return;
    }

    list.sort(function(a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });

    results.innerHTML = list.map(function(soil) {
        return `
            <div class="soil-card" data-id="${esc(soil.id)}">

                <span class="tag">${esc(soil.type)}</span>

                <h3>${esc(soil.project)}</h3>

                <p><strong>Area:</strong> <span class="area-name">${esc(soil.location)}</span></p>

                <p><strong>District:</strong> ${esc(soil.district)}, ${esc(soil.state)}</p>

                <p><strong>Available:</strong> ${fmtQty(soil.quantity)} m³</p>

                <p>${esc(soil.description || "")}</p>

                <button class="request-btn">Request this soil</button>

            </div>
        `;
    }).join("");
}

function searchSoil() {

    const state = document.getElementById("searchState").value;
    const district = document.getElementById("searchDistrict").value;
    const address = document.getElementById("searchAddress").value.trim();

    if (!state || !district || !address) {
        toast("Missing information", "Please select your state, district and type your delivery location.", "error");
        return;
    }

    activeSearch = {
        state: state,
        district: district,
        address: address,
        type: document.getElementById("searchType").value,
        qty: Number(document.getElementById("searchQuantity").value) || 0
    };

    renderResults();
}

function showAllSoil() {

    document.getElementById("searchType").value = "";
    document.getElementById("searchQuantity").value = "";

    activeSearch = { all: true };

    renderResults();
}

// Live updates: whenever anyone adds or buys soil, the list refreshes
store.subscribeListings(function(listings) {
    allListings = listings;
    renderResults();
});

// Click on a soil card -> open request window
document.getElementById("soilResults").addEventListener("click", function(e) {
    const card = e.target.closest(".soil-card");
    if (card) {
        openRequest(card.dataset.id);
    }
});


/* =====================================================
   REQUEST SOIL (modal)
===================================================== */

let currentListing = null;
let currentDelivery = null;

function openRequest(listingId) {

    const soil = allListings.find(function(l) { return l.id === listingId; });

    if (!soil) {
        toast("Not available", "This soil is no longer available.", "error");
        return;
    }

    const state = document.getElementById("searchState").value;
    const district = document.getElementById("searchDistrict").value;
    const address = document.getElementById("searchAddress").value.trim();

    if (!state || !district || !address) {
        toast("Where should we deliver?", "Please select your state, district and delivery location first.", "error");
        document.getElementById("find").scrollIntoView();
        return;
    }

    currentListing = soil;
    currentDelivery = { state: state, district: district, address: address };

    const wanted = Number(document.getElementById("searchQuantity").value) || soil.quantity;

    document.getElementById("modalFrom").innerHTML =
        "<strong>From:</strong> " + esc(soil.location) + ", " + esc(soil.district) + ", " + esc(soil.state) +
        " (" + esc(soil.project) + ")";

    document.getElementById("modalTo").innerHTML =
        "<strong>To:</strong> " + esc(address) + ", " + esc(district) + ", " + esc(state);

    document.getElementById("modalAvailable").innerHTML =
        "<strong>" + esc(soil.type) + "</strong> — " + fmtQty(soil.quantity) + " m³ available";

    const qtyInput = document.getElementById("modalQuantity");
    qtyInput.max = soil.quantity;
    qtyInput.value = Math.min(wanted, soil.quantity);

    updateEtaPreview();

    document.getElementById("requestModal").classList.add("show");
}

function closeModal() {
    document.getElementById("requestModal").classList.remove("show");
    currentListing = null;
}

function updateEtaPreview() {

    const qty = Number(document.getElementById("modalQuantity").value);
    const box = document.getElementById("modalEta");

    if (!qty || qty <= 0) {
        box.textContent = "Enter a quantity to see the estimated arrival.";
        return;
    }

    const trips = Math.ceil(qty / LORRY_CAPACITY_M3);

    box.innerHTML =
        "🚚 About " + trips + " lorry trip(s)<br>" +
        "<strong>Estimated arrival:</strong> " + fmtDate(Date.now() + estimateMs(qty));
}

document.getElementById("modalQuantity").addEventListener("input", updateEtaPreview);

document.getElementById("requestModal").addEventListener("click", function(e) {
    if (e.target === this) {
        closeModal();
    }
});

async function confirmRequest() {

    if (!currentListing) return;

    const qty = Number(document.getElementById("modalQuantity").value);

    if (!qty || qty <= 0) {
        toast("Invalid quantity", "Please enter how many m³ you need.", "error");
        return;
    }

    if (qty > currentListing.quantity) {
        toast("Too much", "Only " + fmtQty(currentListing.quantity) + " m³ is available.", "error");
        return;
    }

    const btn = document.getElementById("confirmBtn");
    btn.disabled = true;

    const now = Date.now();
    const soil = currentListing;

    const requestData = {
        clientId: clientId,
        project: soil.project,
        soilType: soil.type,
        quantity: qty,
        fromArea: soil.location,
        fromDistrict: soil.district,
        fromState: soil.state,
        toAddress: currentDelivery.address,
        toDistrict: currentDelivery.district,
        toState: currentDelivery.state,
        createdAt: now,
        etaAt: now + estimateMs(qty),
        status: "processing"
    };

    try {

        await store.reserve(soil.id, qty, requestData);

        closeModal();

        toast(
            "Your request is being processed",
            fmtQty(qty) + " m³ of " + soil.type + " from " + soil.location +
            ". Estimated arrival: " + fmtDate(requestData.etaAt),
            "success"
        );

        document.getElementById("requests").scrollIntoView();

    } catch (err) {
        toast("Request failed", err.message, "error");
    }

    btn.disabled = false;
}


/* =====================================================
   DELIVERY TRACKER
===================================================== */

let myRequests = [];
const arriving = new Set();

const STAGES = ["Processing", "Loading", "On the way", "Arrived"];

function stageOf(r, now) {

    if (r.status === "delivered") return 3;

    const progress = (now - r.createdAt) / (r.etaAt - r.createdAt);

    if (progress >= 1) return 3;
    if (progress < 0.2) return 0;
    if (progress < 0.45) return 1;
    return 2;
}

function renderRequests() {

    const box = document.getElementById("requestList");

    if (myRequests.length === 0) {
        box.innerHTML = '<div class="empty-state">You have no soil requests yet.</div>';
        return;
    }

    const now = Date.now();

    const sorted = myRequests.slice().sort(function(a, b) { return b.createdAt - a.createdAt; });

    box.innerHTML = sorted.map(function(r) {

        const stage = stageOf(r, now);
        const delivered = r.status === "delivered";

        let percent = Math.min(100, Math.max(5, ((now - r.createdAt) / (r.etaAt - r.createdAt)) * 100));
        if (delivered) percent = 100;

        const steps = STAGES.map(function(name, i) {
            return '<div class="' + (i <= stage ? "done" : "") + '">' + name + "</div>";
        }).join("");

        return `
            <div class="request-card ${delivered ? "delivered" : ""}">

                <div class="request-head">
                    <h3>${esc(r.soilType)} — ${fmtQty(r.quantity)} m³</h3>
                    <span class="badge ${delivered ? "delivered" : ""}">
                        ${delivered ? "✅ Delivered" : "⏳ " + STAGES[stage]}
                    </span>
                </div>

                <p><strong>From:</strong> ${esc(r.fromArea)}, ${esc(r.fromDistrict)}, ${esc(r.fromState)}</p>

                <p><strong>To:</strong> ${esc(r.toAddress)}, ${esc(r.toDistrict)}, ${esc(r.toState)}</p>

                <p><strong>Requested:</strong> ${fmtDate(r.createdAt)}</p>

                <p>
                    ${delivered
                        ? "<strong>Arrived:</strong> " + fmtDate(r.arrivedAt || r.etaAt)
                        : "<strong>Estimated arrival:</strong> " + fmtDate(r.etaAt)}
                </p>

                <div class="steps">${steps}</div>

                <div class="progress"><div style="width:${percent}%"></div></div>

                ${delivered ? "" :
                    '<button class="received-button" onclick="markArrived(\'' + esc(r.id) + '\')">✅ Confirm soil received</button>'}

            </div>
        `;
    }).join("");
}

async function markArrived(id) {

    const r = myRequests.find(function(x) { return x.id === id; });

    if (!r || r.status === "delivered" || arriving.has(id)) return;

    arriving.add(id);

    try {

        await store.updateRequest(id, { status: "delivered", arrivedAt: Date.now() });

        toast(
            "Soil has arrived! 🎉",
            fmtQty(r.quantity) + " m³ of " + r.soilType + " has arrived at " +
            r.toAddress + ", " + r.toDistrict + ".",
            "success"
        );

    } catch (err) {
        console.error(err);
        toast("Update failed", "Could not update the delivery status.", "error");
    }

    arriving.delete(id);
}

// Check every 15 seconds: refresh progress and announce arrivals
function tick() {

    const now = Date.now();

    myRequests.forEach(function(r) {
        if (r.status !== "delivered" && now >= r.etaAt) {
            markArrived(r.id);
        }
    });

    renderRequests();
}

store.subscribeRequests(clientId, function(requests) {
    myRequests = requests;
    tick();
});

setInterval(tick, 15000);


/* =====================================================
   LIST SURPLUS SOIL (saved to cloud)
===================================================== */

document.getElementById("soilForm")
.addEventListener("submit", async function(event) {

    event.preventDefault();

    const button = event.target.querySelector("button[type='submit']");
    button.disabled = true;

    const newSoil = {
        project: document.getElementById("projectName").value.trim(),
        state: document.getElementById("listState").value,
        district: document.getElementById("listDistrict").value,
        location: document.getElementById("location").value.trim(),
        type: document.getElementById("soilType").value,
        quantity: Number(document.getElementById("quantity").value),
        description: document.getElementById("description").value.trim()
    };

    try {

        await store.addListing(newSoil);

        toast(
            "Soil listing added",
            CLOUD_ENABLED
                ? "Your listing is now visible to everyone."
                : "Saved in this browser (demo mode).",
            "success"
        );

        document.getElementById("soilForm").reset();
        document.getElementById("listDistrict").disabled = true;

    } catch (err) {
        console.error(err);
        toast("Could not save", "Please check your connection and try again.", "error");
    }

    button.disabled = false;
});
