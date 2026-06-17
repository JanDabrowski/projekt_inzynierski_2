const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);

async function sendVerificationEmail(email, ver_code, username, password) {
    console.log("Sending email via Resend to:", email);
    try {
        const response = await resend.emails.send({
            from: 'Dyspoflex <onboarding@resend.dev>',
            to: 'r.j.dabrowski@outlook.com',
            subject: 'Aktywacja konta - Dyspoflex',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
                    <h2 style="color: #007bff; text-align: center;">Witaj w Dyspoflex!</h2>
                    <img src="http://localhost:443/images/dyspoflex-logo.png" alt="Dyspoflex Logo" style="height: 100px; margin: 0 auto; display: block;">
                    <p>Twoje konto pracownicze zostało pomyślnie utworzone przez administratora.</p>
                    <p>Oto Twoje dane do logowania:</p>
                    <div style="background-color: #f8f9fa; padding: 15px; border-radius: 5px; margin: 15px 0;">
                        <p style="margin: 5px 0;"><strong>Nazwa użytkownika (login):</strong> ${username}</p>
                        <p style="margin: 5px 0;"><strong>Hasło tymczasowe:</strong> ${password}</p>
                    </div>
                    <p>Aby móc się zalogować, musisz najpierw aktywować swoje konto klikając w poniższy przycisk:</p>
                    <div style="text-align: center; margin: 25px 0;">
                        <a href="http//localhost:443/set-password?token=${ver_code}" style="background-color: #007bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">Aktywuj konto</a>
                    </div>
                    <p style="color: #6c757d; font-size: 0.85rem; text-align: center;">Wiadomość wygenerowana automatycznie przez Dyspoflex. Proszę nie odpowiadać na tę wiadomość.</p>
                </div>
            `
        });

        if (response.error) {
            console.error("Resend API error:", response.error);
        } else {
            console.log("Resend API success:", response.data);
        }
    } catch (err) {
        console.error("Failed to send email due to network/unexpected error:", err);
    }
}

async function sendPasswordResetEmail(email, reset_token, host) {
    console.log("Sending password reset email via Resend to:", email);
    try {
        const response = await resend.emails.send({
            from: 'Dyspoflex <onboarding@resend.dev>',
            to: 'r.j.dabrowski@outlook.com',
            subject: 'Resetowanie hasła - Dyspoflex',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
                    <h2 style="color: #007bff; text-align: center;">Resetowanie hasła w Dyspoflex</h2>
                    <img src="http://localhost:443/images/dyspoflex-logo.png" alt="Dyspoflex Logo" style="height: 100px; margin: 0 auto; display: block;">
                    <p>Otrzymaliśmy prośbę o zresetowanie hasła do Twojego konta w systemie Dyspoflex.</p>
                    <p>Aby zresetować hasło, kliknij w poniższy przycisk (link jest ważny przez 1 godzinę):</p>
                    <div style="text-align: center; margin: 25px 0;">
                        <a href="http://localhost:443/reset-password?token=${reset_token}" style="background-color: #007bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">Zresetuj hasło</a>
                    </div>
                    <p>Jeśli nie prosiłeś o zresetowanie hasła, zignoruj tę wiadomość.</p>
                    <p style="color: #6c757d; font-size: 0.85rem; text-align: center;">Wiadomość wygenerowana automatycznie przez Dyspoflex. Proszę nie odpowiadać na tę wiadomość.</p>
                </div>
            `
        });
        if (response.error) {
            console.error("Resend API error (reset):", response.error);
        } else {
            console.log("Resend API success (reset):", response.data);
        }
    } catch (err) {
        console.error("Failed to send password reset email:", err);
    }
}
module.exports = { sendVerificationEmail, sendPasswordResetEmail }