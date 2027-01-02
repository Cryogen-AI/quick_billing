// Extras of the Cryogen.AI login page (www/login.html), after Frappe's login.js.
(function () {
	// Greeting by the visitor's own clock.
	const greet = document.querySelector(".qb-greet");
	if (greet) {
		const hour = new Date().getHours();
		const part = hour >= 4 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : "evening";
		greet.querySelector("span").textContent = greet.dataset[part];
		greet.classList.toggle("is-night", part === "evening");
	}

	// Show / Hide the password.
	document.querySelectorAll(".qb-show").forEach((button) => {
		button.addEventListener("click", () => {
			const input = document.getElementById(button.dataset.target);
			const show = input.type === "password";
			input.type = show ? "text" : "password";
			button.textContent = show ? button.dataset.hide : button.dataset.show;
			button.setAttribute("aria-pressed", String(show));
			input.focus();
		});
	});

	// Frappe's separate "#email" screen has the same fields as ours.
	login.email = login.login;

	// Older Frappe versions write a failed login on the button itself; show it
	// above the fields and give the button its label back (newer ones do already).
	if (!login.show_error_banner) {
		const labels = new Map();
		document.querySelectorAll(".qb-login .btn-primary").forEach((b) => labels.set(b, b.textContent));
		const frappe_set_invalid = login.set_invalid;
		login.set_invalid = function (message) {
			frappe_set_invalid(message);
			const $banner = $("section:visible .login-error-banner");
			if (!$banner.length) return; // the verification code screen
			$banner.removeClass("hidden").find(".es-alert__title").text(message);
			$("section:visible .btn-primary").each(function () {
				labels.has(this) && $(this).text(labels.get(this));
			});
		};
		$(".qb-login .page-card-body input").on("input", function () {
			$(this).closest(".page-card-body").removeClass("invalid").find(".login-error-banner").addClass("hidden");
		});
	}
})();
