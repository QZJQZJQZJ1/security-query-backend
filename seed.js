require('dotenv').config();
const mongoose = require('mongoose');

// --- 数据模型 ---
const QueryLogSchema = new mongoose.Schema({
    ip: String,
    location: String,
    timestamp: { type: Date, default: Date.now },
});

const ProductSchema = new mongoose.Schema({
    productCode: { type: String, required: true, unique: true, index: true },
    firstQueryTimestamp: { type: Date },
    totalQueryCount: { type: Number, default: 0 },
    queries: [QueryLogSchema],
});

const AuthenticityCode = mongoose.model('AuthenticityCode', ProductSchema, 'authenticity_codes');

// --- 辅助函数 ---
function generateRandomCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 16; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

function formatCode(code) {
    return code.replace(/(.{4})/g, '$1 ').trim();
}

// --- 主函数 ---
const seedDatabase = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
        });
        console.log('成功连接到 MongoDB Atlas，准备向 [authenticity_codes] 集合插入数据...');

        console.log('正在清空 authenticity_codes 集合...');
        await AuthenticityCode.deleteMany({});
        console.log('集合已清空。');

        const totalCodes = 20000;
        const codesToInsert = [];
        const generatedCodes = new Set();

        console.log(`正在生成 ${totalCodes} 个唯一的防伪码...`);

        while (generatedCodes.size < totalCodes) {
            const rawCode = generateRandomCode();
            if (!generatedCodes.has(rawCode)) {
                generatedCodes.add(rawCode);
                const formattedCode = formatCode(rawCode);
                codesToInsert.push({
                    productCode: formattedCode,
                    queries: [],
                    totalQueryCount: 0, // 初始化总次数为0
                });
            }
        }

        console.log('防伪码生成完毕，准备批量插入数据库...');

        await AuthenticityCode.insertMany(codesToInsert);

        console.log(`成功！${totalCodes} 个防伪码已成功插入 [authenticity_codes] 集合。`);

    } catch (error) {
        console.error('发生错误:', error);
    } finally {
        await mongoose.connection.close();
        console.log('数据库连接已关闭。');
    }
};

seedDatabase();

// C7GG GVW7 CYTH OWH6