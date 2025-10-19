require('dotenv').config();
const mongoose = require('mongoose');

// --- 1. 定义和 server.js/seed.js 中完全一致的数据模型 ---
// 确保模型定义与你的数据库结构匹配

const QueryLogSchema = new mongoose.Schema({
    ip: String,
    location: String,
    timestamp: { type: Date, default: Date.now },
});

const ProductSchema = new mongoose.Schema({
    productCode: { type: String, required: true, unique: true, index: true },
    queries: [QueryLogSchema],
});

// 关键：指定模型连接到 'authenticity_codes' 集合
const AuthenticityCode = mongoose.model('AuthenticityCode', ProductSchema, 'authenticity_codes');

/**
 * 格式化日期时间为易读格式
 * @param {string | Date} isoString - ISO 8601 格式的日期字符串或 Date 对象
 * @returns {string} 格式化后的字符串
 */
function formatDateTime(isoString) {
    if (!isoString) return 'N/A';
    const date = new Date(isoString);
    // 使用 toLocaleString 指定中文和24小时制
    return date.toLocaleString('zh-CN', { hour12: false });
}

/**
 * 主函数，用于直接查询数据库获取防伪码历史
 * @param {string} code - 需要查询的防伪码
 */
async function getQueryHistoryDirectly(code) {
    if (!code || typeof code !== 'string') {
        console.error('错误：无效的防伪码。');
        return;
    }

    const trimmedCode = code.trim();
    console.log(`正在数据库中直接查询防伪码: "${trimmedCode}"`);
    console.log('------------------------------------------');

    try {
        // --- 2. 连接数据库 ---
        await mongoose.connect(process.env.MONGO_URI, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
        });
        console.log('✅ 成功连接到 MongoDB Atlas。');

        // --- 3. 执行数据库查询 ---
        const product = await AuthenticityCode.findOne({ productCode: trimmedCode });

        if (!product) {
            console.log(`\n❌ 在 "authenticity_codes" 集合中未找到产品编码为 "${trimmedCode}" 的记录。`);
            return; // 结束函数执行
        }

        // --- 4. 处理并打印查询结果 ---
        console.log('✅ 查询成功！');

        // 按时间降序排序查询记录
        const queries = product.queries.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const totalQueries = queries.length;

        console.log(`\n========== 查询结果摘要 ==========`);
        console.log(`产品身份编码: ${product.productCode}`);
        console.log(`累计查询次数: ${totalQueries}`);

        if (totalQueries > 0) {
            console.log(`首次查询时间: ${formatDateTime(queries[queries.length - 1].timestamp)}`);
            console.log(`最后查询时间: ${formatDateTime(queries[0].timestamp)}`);
        } else {
            console.log('首次查询时间: 暂无记录');
            console.log('最后查询时间: 暂无记录');
        }
        console.log(`====================================\n`);

        if (totalQueries > 0) {
            console.log('📜 详细查询历史记录 (按时间从近到远):');
            queries.forEach((log, index) => {
                console.log(`
    [记录 #${index + 1}]
    查询时间: ${formatDateTime(log.timestamp)}
    查询 IP : ${log.ip}
    查询地点: ${log.location}`);
            });
        } else {
            console.log('📜 暂无详细查询历史记录。');
        }

    } catch (error) {
        console.error('❌ 操作失败！');
        console.error('  错误详情:', error.message);
    } finally {
        // --- 5. 无论成功与否，都关闭数据库连接 ---
        if (mongoose.connection.readyState === 1) {
            await mongoose.connection.close();
            console.log('\n数据库连接已关闭。');
        }
    }
}

// --- 脚本入口 ---
// 从命令行参数获取要查询的防伪码
const codeToQuery = process.argv[2];

if (!codeToQuery) {
    console.log('请提供一个防伪码作为参数！');
    console.log('用法: node query.js "XXXX XXXX XXXX XXXX"');
    process.exit(1);
}

// 执行查询
getQueryHistoryDirectly(codeToQuery);