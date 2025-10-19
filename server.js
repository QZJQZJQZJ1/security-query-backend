require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const axios = require('axios');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// --- 中间件 ---
app.use(cors());
app.use(express.json());
app.set('trust proxy', true);
app.use(express.static(path.join(__dirname, 'public')));

// --- 数据库连接 ---
mongoose.connect(process.env.MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
}).then(() => {
    console.log('成功连接到 MongoDB Atlas');
}).catch(err => {
    console.error('数据库连接失败:', err);
});

// --- Mongoose 数据模型 ---
const QueryLogSchema = new mongoose.Schema({
    ip: String,
    location: String,
    timestamp: { type: Date, default: Date.now },
});

// ======================= 修改点 1: 增加 firstQueryTimestamp 字段 =======================
const ProductSchema = new mongoose.Schema({
    productCode: { type: String, required: true, unique: true, index: true },
    firstQueryTimestamp: { type: Date }, // 用于永久记录首次查询时间
    totalQueryCount: { type: Number, default: 0 }, // 新增：用于累计总查询次数
    queries: [QueryLogSchema], // 只保留最新的10条
});
// =================================================================================

const AuthenticityCode = mongoose.model('AuthenticityCode', ProductSchema, 'authenticity_codes');

// --- API 路由 ---
app.get('/api/query/:productCode', async (req, res) => {
    try {
        const { productCode: incomingCode } = req.params;
        let clientIp = req.ip;

        const normalizedCode = incomingCode
            .replace(/\s/g, '')
            .toUpperCase()
            .replace(/(.{4})/g, '$1 ')
            .trim();

        if (normalizedCode.length !== 19) {
            return res.status(400).json({ message: '无效的防伪码格式。' });
        }

        if (clientIp === '::1' || clientIp === '127.0.0.1') {
            console.log('检测到本地请求，模拟一个公网IP用于测试...');
            clientIp = '116.179.32.37';
        }

        let location = '未知地点';
        try {
            const geoResponse = await axios.get(`http://ip-api.com/json/${clientIp}?lang=zh-CN`);
            if (geoResponse.data.status === 'success') {
                if (geoResponse.data.countryCode === 'CN') {
                    location = `${geoResponse.data.regionName}${geoResponse.data.city}`;
                } else {
                    location = geoResponse.data.country;
                }
            }
        } catch (geoError) {
            console.error('IP地理位置查询失败:', geoError.message);
        }

        const newQuery = {
            ip: req.ip,
            location: location,
            timestamp: new Date(),
        };

        // ======================= 修改点 2: 优化数据库更新逻辑 =======================
        // 使用 $setOnInsert 仅在创建文档时设置首次查询时间
        // 使用 $push, $sort, 和 $slice 组合来添加并裁剪数组
        const updateOperation = {
            $inc: { totalQueryCount: 1 }, // 无论如何，总次数都原子性地+1
            $push: {
                queries: {
                    $each: [newQuery],
                    $sort: { timestamp: -1 },
                    $slice: 10
                }
            }
        };

        // 先查找一次，判断是否是真正的“首次查询”
        const existingProduct = await AuthenticityCode.findOne({ productCode: normalizedCode });

        // 如果文档是全新的(upsert)，或者文档已存在但`firstQueryTimestamp`字段还没有值
        // 那么这次查询就是首次查询，我们需要设置首次查询时间
        if (!existingProduct || !existingProduct.firstQueryTimestamp) {
            updateOperation.$set = { firstQueryTimestamp: newQuery.timestamp };
        }

        // 执行最终的更新操作
        const updatedProduct = await AuthenticityCode.findOneAndUpdate(
            { productCode: normalizedCode },
            updateOperation,
            { new: true, upsert: true, setDefaultsOnInsert: true }
        );
        // =================================================================================

        const queries = updatedProduct.queries; // 此处 queries 已经由数据库排好序

        // ======================= 修改点 3: 更新 API 响应数据 =======================
        const responseData = {
            productCode: updatedProduct.productCode,
            totalQueries: updatedProduct.totalQueryCount, // 返回真实的累计总次数，而不是IP记录数
            firstQueryTime: updatedProduct.firstQueryTimestamp, // 从正确设置的字段获取首次查询时间
            lastQueryTime: queries.length > 0 ? queries[0].timestamp : null,
            queryLog: queries, // 返回裁剪后的最新10条记录
        };
        // =================================================================================

        res.json(responseData);

    } catch (error) {
        console.error('API处理出错:', error);
        res.status(500).json({ message: '服务器内部错误' });
    }
});

// 启动服务器
app.listen(PORT, () => {
    console.log(`服务器正在 http://localhost:${PORT} 上运行`);
});