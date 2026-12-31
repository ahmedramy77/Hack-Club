function welcomeUser() {
    // Get the user's name
    let name = document.getElementById("name").value;
    // Display welcome message
    document.getElementById("message").innerText =
        "Welcome to IgniteED, " + name;
}