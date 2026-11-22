- Bring `type_card` in line with the Lammy 10K kit's rules
	- Review broken formats and out-of-date references and documents
	- Pull the latest skills version
	- Address broken promises and guidelines not adhered to
- Make the minimum width of the app `400px`.
- Fix the Screen Width Bug:
	- To Reproduce:
		1. Put the app in 400px
		2. Play flags and get to `South Georgia and the South Sandwich Islands`.
		3. Notice that the text gets cut off.
	- Expected Outcome: The text wraps, adapting to the width while maintaining presentable
- Fix the Navigation Bug:
	- To Reproduce:
		1. Put the app in 400px.
		2. Use `j` and `k` to navigate, and notice it appropriately navigates the sets
		3. Navigate back to a random set and press `Enter`.
		4. Use `j` and `k` to navigate and notice it appropriately navigates the entries
		5. Press `Escape`
		6. Notice how we can't get back to the sidebar navigation
	- Expected Outcome: The user is able to navigate away from a particular set
- Organize the following `src` folders into sub-folders to fix the current flat structure and improve modularity and maintainability: `\app` and `\core`.
- On a new app install, the app now suggests a user to install a 'starter set package', containing all the sets the app currently launches with in a folder called `starter sets`.
- In a play, upon missing a picture or model question, similar to `not this ...` cards, we should be able to click on the correction picture and have it expand or press `Up`.
- The current algorithm presents failed items in review too fast. Let's fix or else explain why (if it's a feature of FSRS).
- In the 'finish screen' after a review, the done button is not visible. Make it visible so users know what pressing enter does right away.
- Delete all branches except main to clean up the worktree and reduce size.