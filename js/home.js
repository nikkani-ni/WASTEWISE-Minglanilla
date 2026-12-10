/* [FILE] Landing menu: open, close, account menu, scroll state.
   Full map: ADJUST.txt */
document.addEventListener("DOMContentLoaded", () => {
    const menuToggle = document.getElementById("menuToggle");
    const navLinks = document.getElementById("navLinks");
    const navbar = document.querySelector(".site-nav");
    const accountToggle = document.getElementById("accountToggle");
    const accountLinks = document.getElementById("accountLinks");

    const setAccountOpen = (isOpen) => {
        if (!accountToggle || !accountLinks) return;
        accountToggle.setAttribute("aria-expanded", String(isOpen));
        accountLinks.hidden = !isOpen;
    };

    if (accountToggle && accountLinks) {
        accountToggle.addEventListener("click", () => {
            setAccountOpen(accountLinks.hidden);
        });

        accountLinks.querySelectorAll("a").forEach((link) => {
            link.addEventListener("click", () => setAccountOpen(false));
        });

        document.addEventListener("click", (event) => {
            if (!accountToggle.parentElement.contains(event.target)) {
                setAccountOpen(false);
            }
        });
    }

    if (!menuToggle || !navLinks) return;

    const setMenuOpen = (isOpen) => {
        navLinks.classList.toggle("open", isOpen);
        if (navbar) navbar.classList.toggle("menu-is-open", isOpen);
        menuToggle.setAttribute("aria-expanded", String(isOpen));
        menuToggle.setAttribute(
            "aria-label",
            isOpen ? "Close navigation menu" : "Open navigation menu"
        );
    };

    menuToggle.addEventListener("click", () => {
        setMenuOpen(!navLinks.classList.contains("open"));
    });

    navLinks.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => {
            setMenuOpen(false);
            navLinks.querySelectorAll("a").forEach((item) => item.classList.remove("active"));
            link.classList.add("active");
        });
    });

    const updateNavbar = () => {
        if (navbar) navbar.classList.toggle("is-scrolled", window.scrollY > 24);
    };
    updateNavbar();
    window.addEventListener("scroll", updateNavbar, { passive: true });

    document.addEventListener("click", (event) => {
        if (
            !navLinks.contains(event.target) &&
            !menuToggle.contains(event.target)
        ) {
            setMenuOpen(false);
        }
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            setMenuOpen(false);
            setAccountOpen(false);
        }
    });

    const guideSwipe = document.querySelector("[data-guide-swipe]");
    if (guideSwipe) {
        const track = guideSwipe.querySelector(".guide-swipe-track");
        const cards = [...guideSwipe.querySelectorAll(".guide-swipe-card")];
        const dotsWrap = guideSwipe.querySelector(".guide-swipe-dots");
        if (track && cards.length && dotsWrap) {
            const dots = cards.map((_, index) => {
                const button = document.createElement("button");
                button.type = "button";
                button.setAttribute("role", "tab");
                button.setAttribute("aria-label", "Go to step " + (index + 1));
                button.addEventListener("click", () => {
                    cards[index].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                });
                dotsWrap.appendChild(button);
                return button;
            });

            const setActive = (index) => {
                dots.forEach((dot, i) => dot.setAttribute("aria-selected", String(i === index)));
            };

            const nearestIndex = () => {
                const mid = track.scrollLeft + track.clientWidth / 2;
                let best = 0;
                let bestDist = Infinity;
                cards.forEach((card, index) => {
                    const center = card.offsetLeft + card.offsetWidth / 2;
                    const dist = Math.abs(center - mid);
                    if (dist < bestDist) {
                        bestDist = dist;
                        best = index;
                    }
                });
                return best;
            };

            track.addEventListener("scroll", () => setActive(nearestIndex()), { passive: true });
            setActive(0);

            let pointerId = null;
            let startX = 0;
            let startLeft = 0;
            let moved = false;

            track.addEventListener("pointerdown", (event) => {
                if (event.pointerType === "mouse" && event.button !== 0) return;
                pointerId = event.pointerId;
                startX = event.clientX;
                startLeft = track.scrollLeft;
                moved = false;
                track.classList.add("is-dragging");
                track.setPointerCapture(pointerId);
            });

            track.addEventListener("pointermove", (event) => {
                if (pointerId !== event.pointerId) return;
                const delta = event.clientX - startX;
                if (Math.abs(delta) > 4) moved = true;
                track.scrollLeft = startLeft - delta;
            });

            const endDrag = (event) => {
                if (pointerId !== event.pointerId) return;
                pointerId = null;
                track.classList.remove("is-dragging");
                if (moved) {
                    const index = nearestIndex();
                    cards[index].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                    setActive(index);
                }
            };

            track.addEventListener("pointerup", endDrag);
            track.addEventListener("pointercancel", endDrag);
        }
    }
});
