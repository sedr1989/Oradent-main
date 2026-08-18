const { GoogleGenAI } = require("@google/genai");
const { Client } = require("pg");

module.exports = async (req, res) => {
    // التحقق من أن الطلب قادم من الواتساب عبر بروتوكول POST
    if (req.method !== "POST") {
        return res.status(200).send("سيرفر البوت والواتساب يعمل بنجاح!");
    }

    const incomingMessage = req.body.Body;
    const fromNumber = req.body.From;

    if (!incomingMessage) {
        return res.status(400).send("لا توجد رسالة مستلمة");
    }

    // الاتصال المباشر بقاعدة بيانات Neon السحابية المجانية
    const pgClient = new Client({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false }
    });

    try {
        await pgClient.connect();

        // تشغيل محرك الذكاء الاصطناعي المجاني لـ Gemini
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        
        const systemPrompt = "أنت مساعد ذكي لعيادة أسنان اسمها Oradent. وظيفتك هي فهم رسالة المريض ومساعدته في حجز موعد أو الاستعلام عنه. إذا طلب المريض حجز موعد، قم بصياغة إجابة ترحب به وتؤكد له تلقي طلب الحجز واطلب اسمه والوقت المناسب باللغة العربية بأسلوب مهذب وقصير.";
        
        const aiResponse = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: `${systemPrompt}\nرسالة المريض: ${incomingMessage}`,
        });

        const replyText = aiResponse.text || "أهلاً بك في عيادة Oradent، كيف يمكنني مساعدتك اليوم؟";

        // حفظ طلب الحجز القادم من الواتساب في جدول المواعيد مباشرة لـ Neon
        await pgClient.query(
            "INSERT INTO appointments (patient_name, status, notes) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
            [fromNumber, "pending", "طلب حجز بالواتساب: " + incomingMessage]
        );

        // إرسال الرد التلقائي المتولد من الذكاء الاصطناعي مجدداً إلى هاتف المريض عبر الواتساب
        res.writeHead(200, { "Content-Type": "text/xml" });
        const twiml = `<Response><Message>${replyText}</Message></Response>`;
        res.end(twiml);

    } catch (error) {
        console.error(error);
        res.writeHead(200, { "Content-Type": "text/xml" });
        res.end("<Response><Message>أهلاً بك في عيادة Oradent، تم استلام رسالتك وسيتم مراجعة الموعد وتأكيده معك قريباً.</Message></Response>");
    } finally {
        await pgClient.end();
    }
};
