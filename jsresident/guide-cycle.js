/* [FILE] Resident guide step cycle on about.html */
(function () {
  var root = document.getElementById("guideCycle");
  if (!root) return;

  var steps = [
    {
      num: "01",
      title: "Prepare waste",
      text: "Separate waste where possible, secure it in tied bags, and keep recyclables clean and dry."
    },
    {
      num: "02",
      title: "Follow pickup guidance",
      text: "Check your community’s published day and time, then bring waste out during the collection window."
    },
    {
      num: "03",
      title: "Find your schedule",
      text: "Search by barangay, Purok, or subdivision and select a schedule to view its collection location."
    },
    {
      num: "04",
      title: "Dispose responsibly",
      text: "Do not burn or leave waste in public spaces. Use designated services for bulky or hazardous items."
    },
    {
      num: "05",
      title: "Report improper disposal",
      text: "Send the location, a clear photo, waste type, and a short description to the local team."
    }
  ];

  var big = document.getElementById("guideCycleBig");
  var small = document.getElementById("guideCycleSmall");
  var tabs = root.querySelectorAll(".guide-cycle-tab");
  var active = 0;
  var animating = false;

  function fillCard(card, step) {
    if (!card || !step) return;
    var num = card.querySelector(".guide-cycle-num");
    var title = card.querySelector(".guide-cycle-title");
    var text = card.querySelector(".guide-cycle-text");
    if (num) num.textContent = step.num;
    if (title) title.textContent = step.title;
    if (text) text.textContent = step.text;
  }

  function paint(index, withMotion) {
    var next = ((index % steps.length) + steps.length) % steps.length;
    var prev = (next - 1 + steps.length) % steps.length;
    active = next;
    root.setAttribute("data-active", String(active));

    tabs.forEach(function (tab, i) {
      var on = i === active;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
    });

    if (withMotion) {
      root.classList.remove("is-cycling");
      void root.offsetWidth;
      root.classList.add("is-cycling");
    }

    fillCard(big, steps[active]);
    fillCard(small, steps[prev]);
    small.setAttribute("aria-hidden", "false");
  }

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      var index = Number(tab.getAttribute("data-step"));
      if (!Number.isFinite(index) || index === active || animating) return;
      animating = true;
      paint(index, true);
      window.setTimeout(function () {
        animating = false;
        root.classList.remove("is-cycling");
      }, 520);
    });
  });

  paint(0, false);
})();
