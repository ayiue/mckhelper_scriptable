// Marchkov Scriptable v1.1.8
// Variables used by Scriptable.
// icon-color: deep-blue; icon-glyph: bus;
// 马池口助手：此文件由 npm run build 生成。只需将本文件导入 Scriptable。
// Copyright and license notices: LICENSES.txt (distribute alongside this file).
var qrcode = function() {

  //---------------------------------------------------------------------
  // qrcode
  //---------------------------------------------------------------------

  /**
   * qrcode
   * @param typeNumber 1 to 40
   * @param errorCorrectionLevel 'L','M','Q','H'
   */
  var qrcode = function(typeNumber, errorCorrectionLevel) {

    var PAD0 = 0xEC;
    var PAD1 = 0x11;

    var _typeNumber = typeNumber;
    var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
    var _modules = null;
    var _moduleCount = 0;
    var _dataCache = null;
    var _dataList = [];

    var _this = {};

    var makeImpl = function(test, maskPattern) {

      _moduleCount = _typeNumber * 4 + 17;
      _modules = function(moduleCount) {
        var modules = new Array(moduleCount);
        for (var row = 0; row < moduleCount; row += 1) {
          modules[row] = new Array(moduleCount);
          for (var col = 0; col < moduleCount; col += 1) {
            modules[row][col] = null;
          }
        }
        return modules;
      }(_moduleCount);

      setupPositionProbePattern(0, 0);
      setupPositionProbePattern(_moduleCount - 7, 0);
      setupPositionProbePattern(0, _moduleCount - 7);
      setupPositionAdjustPattern();
      setupTimingPattern();
      setupTypeInfo(test, maskPattern);

      if (_typeNumber >= 7) {
        setupTypeNumber(test);
      }

      if (_dataCache == null) {
        _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
      }

      mapData(_dataCache, maskPattern);
    };

    var setupPositionProbePattern = function(row, col) {

      for (var r = -1; r <= 7; r += 1) {

        if (row + r <= -1 || _moduleCount <= row + r) continue;

        for (var c = -1; c <= 7; c += 1) {

          if (col + c <= -1 || _moduleCount <= col + c) continue;

          if ( (0 <= r && r <= 6 && (c == 0 || c == 6) )
              || (0 <= c && c <= 6 && (r == 0 || r == 6) )
              || (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
            _modules[row + r][col + c] = true;
          } else {
            _modules[row + r][col + c] = false;
          }
        }
      }
    };

    var getBestMaskPattern = function() {

      var minLostPoint = 0;
      var pattern = 0;

      for (var i = 0; i < 8; i += 1) {

        makeImpl(true, i);

        var lostPoint = QRUtil.getLostPoint(_this);

        if (i == 0 || minLostPoint > lostPoint) {
          minLostPoint = lostPoint;
          pattern = i;
        }
      }

      return pattern;
    };

    var setupTimingPattern = function() {

      for (var r = 8; r < _moduleCount - 8; r += 1) {
        if (_modules[r][6] != null) {
          continue;
        }
        _modules[r][6] = (r % 2 == 0);
      }

      for (var c = 8; c < _moduleCount - 8; c += 1) {
        if (_modules[6][c] != null) {
          continue;
        }
        _modules[6][c] = (c % 2 == 0);
      }
    };

    var setupPositionAdjustPattern = function() {

      var pos = QRUtil.getPatternPosition(_typeNumber);

      for (var i = 0; i < pos.length; i += 1) {

        for (var j = 0; j < pos.length; j += 1) {

          var row = pos[i];
          var col = pos[j];

          if (_modules[row][col] != null) {
            continue;
          }

          for (var r = -2; r <= 2; r += 1) {

            for (var c = -2; c <= 2; c += 1) {

              if (r == -2 || r == 2 || c == -2 || c == 2
                  || (r == 0 && c == 0) ) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        }
      }
    };

    var setupTypeNumber = function(test) {

      var bits = QRUtil.getBCHTypeNumber(_typeNumber);

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
      }

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
      }
    };

    var setupTypeInfo = function(test, maskPattern) {

      var data = (_errorCorrectionLevel << 3) | maskPattern;
      var bits = QRUtil.getBCHTypeInfo(data);

      // vertical
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 6) {
          _modules[i][8] = mod;
        } else if (i < 8) {
          _modules[i + 1][8] = mod;
        } else {
          _modules[_moduleCount - 15 + i][8] = mod;
        }
      }

      // horizontal
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 8) {
          _modules[8][_moduleCount - i - 1] = mod;
        } else if (i < 9) {
          _modules[8][15 - i - 1 + 1] = mod;
        } else {
          _modules[8][15 - i - 1] = mod;
        }
      }

      // fixed module
      _modules[_moduleCount - 8][8] = (!test);
    };

    var mapData = function(data, maskPattern) {

      var inc = -1;
      var row = _moduleCount - 1;
      var bitIndex = 7;
      var byteIndex = 0;
      var maskFunc = QRUtil.getMaskFunction(maskPattern);

      for (var col = _moduleCount - 1; col > 0; col -= 2) {

        if (col == 6) col -= 1;

        while (true) {

          for (var c = 0; c < 2; c += 1) {

            if (_modules[row][col - c] == null) {

              var dark = false;

              if (byteIndex < data.length) {
                dark = ( ( (data[byteIndex] >>> bitIndex) & 1) == 1);
              }

              var mask = maskFunc(row, col - c);

              if (mask) {
                dark = !dark;
              }

              _modules[row][col - c] = dark;
              bitIndex -= 1;

              if (bitIndex == -1) {
                byteIndex += 1;
                bitIndex = 7;
              }
            }
          }

          row += inc;

          if (row < 0 || _moduleCount <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    };

    var createBytes = function(buffer, rsBlocks) {

      var offset = 0;

      var maxDcCount = 0;
      var maxEcCount = 0;

      var dcdata = new Array(rsBlocks.length);
      var ecdata = new Array(rsBlocks.length);

      for (var r = 0; r < rsBlocks.length; r += 1) {

        var dcCount = rsBlocks[r].dataCount;
        var ecCount = rsBlocks[r].totalCount - dcCount;

        maxDcCount = Math.max(maxDcCount, dcCount);
        maxEcCount = Math.max(maxEcCount, ecCount);

        dcdata[r] = new Array(dcCount);

        for (var i = 0; i < dcdata[r].length; i += 1) {
          dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset];
        }
        offset += dcCount;

        var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
        var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);

        var modPoly = rawPoly.mod(rsPoly);
        ecdata[r] = new Array(rsPoly.getLength() - 1);
        for (var i = 0; i < ecdata[r].length; i += 1) {
          var modIndex = i + modPoly.getLength() - ecdata[r].length;
          ecdata[r][i] = (modIndex >= 0)? modPoly.getAt(modIndex) : 0;
        }
      }

      var totalCodeCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalCodeCount += rsBlocks[i].totalCount;
      }

      var data = new Array(totalCodeCount);
      var index = 0;

      for (var i = 0; i < maxDcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < dcdata[r].length) {
            data[index] = dcdata[r][i];
            index += 1;
          }
        }
      }

      for (var i = 0; i < maxEcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < ecdata[r].length) {
            data[index] = ecdata[r][i];
            index += 1;
          }
        }
      }

      return data;
    };

    var createData = function(typeNumber, errorCorrectionLevel, dataList) {

      var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);

      var buffer = qrBitBuffer();

      for (var i = 0; i < dataList.length; i += 1) {
        var data = dataList[i];
        buffer.put(data.getMode(), 4);
        buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
        data.write(buffer);
      }

      // calc num max data.
      var totalDataCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalDataCount += rsBlocks[i].dataCount;
      }

      if (buffer.getLengthInBits() > totalDataCount * 8) {
        throw 'code length overflow. ('
          + buffer.getLengthInBits()
          + '>'
          + totalDataCount * 8
          + ')';
      }

      // end code
      if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
        buffer.put(0, 4);
      }

      // padding
      while (buffer.getLengthInBits() % 8 != 0) {
        buffer.putBit(false);
      }

      // padding
      while (true) {

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD0, 8);

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD1, 8);
      }

      return createBytes(buffer, rsBlocks);
    };

    _this.addData = function(data, mode) {

      mode = mode || 'Byte';

      var newData = null;

      switch(mode) {
      case 'Numeric' :
        newData = qrNumber(data);
        break;
      case 'Alphanumeric' :
        newData = qrAlphaNum(data);
        break;
      case 'Byte' :
        newData = qr8BitByte(data);
        break;
      case 'Kanji' :
        newData = qrKanji(data);
        break;
      default :
        throw 'mode:' + mode;
      }

      _dataList.push(newData);
      _dataCache = null;
    };

    _this.isDark = function(row, col) {
      if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
        throw row + ',' + col;
      }
      return _modules[row][col];
    };

    _this.getModuleCount = function() {
      return _moduleCount;
    };

    _this.make = function() {
      if (_typeNumber < 1) {
        var typeNumber = 1;

        for (; typeNumber < 40; typeNumber++) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
          var buffer = qrBitBuffer();

          for (var i = 0; i < _dataList.length; i++) {
            var data = _dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
            data.write(buffer);
          }

          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i++) {
            totalDataCount += rsBlocks[i].dataCount;
          }

          if (buffer.getLengthInBits() <= totalDataCount * 8) {
            break;
          }
        }

        _typeNumber = typeNumber;
      }

      makeImpl(false, getBestMaskPattern() );
    };

    _this.createTableTag = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var qrHtml = '';

      qrHtml += '<table style="';
      qrHtml += ' border-width: 0px; border-style: none;';
      qrHtml += ' border-collapse: collapse;';
      qrHtml += ' padding: 0px; margin: ' + margin + 'px;';
      qrHtml += '">';
      qrHtml += '<tbody>';

      for (var r = 0; r < _this.getModuleCount(); r += 1) {

        qrHtml += '<tr>';

        for (var c = 0; c < _this.getModuleCount(); c += 1) {
          qrHtml += '<td style="';
          qrHtml += ' border-width: 0px; border-style: none;';
          qrHtml += ' border-collapse: collapse;';
          qrHtml += ' padding: 0px; margin: 0px;';
          qrHtml += ' width: ' + cellSize + 'px;';
          qrHtml += ' height: ' + cellSize + 'px;';
          qrHtml += ' background-color: ';
          qrHtml += _this.isDark(r, c)? '#000000' : '#ffffff';
          qrHtml += ';';
          qrHtml += '"/>';
        }

        qrHtml += '</tr>';
      }

      qrHtml += '</tbody>';
      qrHtml += '</table>';

      return qrHtml;
    };

    _this.createSvgTag = function(cellSize, margin, alt, title) {

      var opts = {};
      if (typeof arguments[0] == 'object') {
        // Called by options.
        opts = arguments[0];
        // overwrite cellSize and margin.
        cellSize = opts.cellSize;
        margin = opts.margin;
        alt = opts.alt;
        title = opts.title;
      }

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      // Compose alt property surrogate
      alt = (typeof alt === 'string') ? {text: alt} : alt || {};
      alt.text = alt.text || null;
      alt.id = (alt.text) ? alt.id || 'qrcode-description' : null;

      // Compose title property surrogate
      title = (typeof title === 'string') ? {text: title} : title || {};
      title.text = title.text || null;
      title.id = (title.text) ? title.id || 'qrcode-title' : null;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var c, mc, r, mr, qrSvg='', rect;

      rect = 'l' + cellSize + ',0 0,' + cellSize +
        ' -' + cellSize + ',0 0,-' + cellSize + 'z ';

      qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
      qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : '';
      qrSvg += ' viewBox="0 0 ' + size + ' ' + size + '" ';
      qrSvg += ' preserveAspectRatio="xMinYMin meet"';
      qrSvg += (title.text || alt.text) ? ' role="img" aria-labelledby="' +
          escapeXml([title.id, alt.id].join(' ').trim() ) + '"' : '';
      qrSvg += '>';
      qrSvg += (title.text) ? '<title id="' + escapeXml(title.id) + '">' +
          escapeXml(title.text) + '</title>' : '';
      qrSvg += (alt.text) ? '<description id="' + escapeXml(alt.id) + '">' +
          escapeXml(alt.text) + '</description>' : '';
      qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
      qrSvg += '<path d="';

      for (r = 0; r < _this.getModuleCount(); r += 1) {
        mr = r * cellSize + margin;
        for (c = 0; c < _this.getModuleCount(); c += 1) {
          if (_this.isDark(r, c) ) {
            mc = c*cellSize+margin;
            qrSvg += 'M' + mc + ',' + mr + rect;
          }
        }
      }

      qrSvg += '" stroke="transparent" fill="black"/>';
      qrSvg += '</svg>';

      return qrSvg;
    };

    _this.createDataURL = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      return createDataURL(size, size, function(x, y) {
        if (min <= x && x < max && min <= y && y < max) {
          var c = Math.floor( (x - min) / cellSize);
          var r = Math.floor( (y - min) / cellSize);
          return _this.isDark(r, c)? 0 : 1;
        } else {
          return 1;
        }
      } );
    };

    _this.createImgTag = function(cellSize, margin, alt) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;

      var img = '';
      img += '<img';
      img += '\u0020src="';
      img += _this.createDataURL(cellSize, margin);
      img += '"';
      img += '\u0020width="';
      img += size;
      img += '"';
      img += '\u0020height="';
      img += size;
      img += '"';
      if (alt) {
        img += '\u0020alt="';
        img += escapeXml(alt);
        img += '"';
      }
      img += '/>';

      return img;
    };

    var escapeXml = function(s) {
      var escaped = '';
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charAt(i);
        switch(c) {
        case '<': escaped += '&lt;'; break;
        case '>': escaped += '&gt;'; break;
        case '&': escaped += '&amp;'; break;
        case '"': escaped += '&quot;'; break;
        default : escaped += c; break;
        }
      }
      return escaped;
    };

    var _createHalfASCII = function(margin) {
      var cellSize = 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r1, r2, p;

      var blocks = {
        '██': '█',
        '█ ': '▀',
        ' █': '▄',
        '  ': ' '
      };

      var blocksLastLineNoMargin = {
        '██': '▀',
        '█ ': '▀',
        ' █': ' ',
        '  ': ' '
      };

      var ascii = '';
      for (y = 0; y < size; y += 2) {
        r1 = Math.floor((y - min) / cellSize);
        r2 = Math.floor((y + 1 - min) / cellSize);
        for (x = 0; x < size; x += 1) {
          p = '█';

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
            p = ' ';
          }

          if (min <= x && x < max && min <= y+1 && y+1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
            p += ' ';
          }
          else {
            p += '█';
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          ascii += (margin < 1 && y+1 >= max) ? blocksLastLineNoMargin[p] : blocks[p];
        }

        ascii += '\n';
      }

      if (size % 2 && margin > 0) {
        return ascii.substring(0, ascii.length - size - 1) + Array(size+1).join('▀');
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.createASCII = function(cellSize, margin) {
      cellSize = cellSize || 1;

      if (cellSize < 2) {
        return _createHalfASCII(margin);
      }

      cellSize -= 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r, p;

      var white = Array(cellSize+1).join('██');
      var black = Array(cellSize+1).join('  ');

      var ascii = '';
      var line = '';
      for (y = 0; y < size; y += 1) {
        r = Math.floor( (y - min) / cellSize);
        line = '';
        for (x = 0; x < size; x += 1) {
          p = 1;

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
            p = 0;
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          line += p ? white : black;
        }

        for (r = 0; r < cellSize; r += 1) {
          ascii += line + '\n';
        }
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.renderTo2dContext = function(context, cellSize) {
      cellSize = cellSize || 2;
      var length = _this.getModuleCount();
      for (var row = 0; row < length; row++) {
        for (var col = 0; col < length; col++) {
          context.fillStyle = _this.isDark(row, col) ? 'black' : 'white';
          context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
        }
      }
    }

    return _this;
  };

  //---------------------------------------------------------------------
  // qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytesFuncs = {
    'default' : function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        bytes.push(c & 0xff);
      }
      return bytes;
    }
  };

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['default'];

  //---------------------------------------------------------------------
  // qrcode.createStringToBytes
  //---------------------------------------------------------------------

  /**
   * @param unicodeData base64 string of byte array.
   * [16bit Unicode],[16bit Bytes], ...
   * @param numChars
   */
  qrcode.createStringToBytes = function(unicodeData, numChars) {

    // create conversion map.

    var unicodeMap = function() {

      var bin = base64DecodeInputStream(unicodeData);
      var read = function() {
        var b = bin.read();
        if (b == -1) throw 'eof';
        return b;
      };

      var count = 0;
      var unicodeMap = {};
      while (true) {
        var b0 = bin.read();
        if (b0 == -1) break;
        var b1 = read();
        var b2 = read();
        var b3 = read();
        var k = String.fromCharCode( (b0 << 8) | b1);
        var v = (b2 << 8) | b3;
        unicodeMap[k] = v;
        count += 1;
      }
      if (count != numChars) {
        throw count + ' != ' + numChars;
      }

      return unicodeMap;
    }();

    var unknownChar = '?'.charCodeAt(0);

    return function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        if (c < 128) {
          bytes.push(c);
        } else {
          var b = unicodeMap[s.charAt(i)];
          if (typeof b == 'number') {
            if ( (b & 0xff) == b) {
              // 1byte
              bytes.push(b);
            } else {
              // 2bytes
              bytes.push(b >>> 8);
              bytes.push(b & 0xff);
            }
          } else {
            bytes.push(unknownChar);
          }
        }
      }
      return bytes;
    };
  };

  //---------------------------------------------------------------------
  // QRMode
  //---------------------------------------------------------------------

  var QRMode = {
    MODE_NUMBER :    1 << 0,
    MODE_ALPHA_NUM : 1 << 1,
    MODE_8BIT_BYTE : 1 << 2,
    MODE_KANJI :     1 << 3
  };

  //---------------------------------------------------------------------
  // QRErrorCorrectionLevel
  //---------------------------------------------------------------------

  var QRErrorCorrectionLevel = {
    L : 1,
    M : 0,
    Q : 3,
    H : 2
  };

  //---------------------------------------------------------------------
  // QRMaskPattern
  //---------------------------------------------------------------------

  var QRMaskPattern = {
    PATTERN000 : 0,
    PATTERN001 : 1,
    PATTERN010 : 2,
    PATTERN011 : 3,
    PATTERN100 : 4,
    PATTERN101 : 5,
    PATTERN110 : 6,
    PATTERN111 : 7
  };

  //---------------------------------------------------------------------
  // QRUtil
  //---------------------------------------------------------------------

  var QRUtil = function() {

    var PATTERN_POSITION_TABLE = [
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
      [6, 30, 54],
      [6, 32, 58],
      [6, 34, 62],
      [6, 26, 46, 66],
      [6, 26, 48, 70],
      [6, 26, 50, 74],
      [6, 30, 54, 78],
      [6, 30, 56, 82],
      [6, 30, 58, 86],
      [6, 34, 62, 90],
      [6, 28, 50, 72, 94],
      [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102],
      [6, 28, 54, 80, 106],
      [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114],
      [6, 34, 62, 90, 118],
      [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126],
      [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134],
      [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142],
      [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150],
      [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158],
      [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166],
      [6, 30, 58, 86, 114, 142, 170]
    ];
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

    var _this = {};

    var getBCHDigit = function(data) {
      var digit = 0;
      while (data != 0) {
        digit += 1;
        data >>>= 1;
      }
      return digit;
    };

    _this.getBCHTypeInfo = function(data) {
      var d = data << 10;
      while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
        d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15) ) );
      }
      return ( (data << 10) | d) ^ G15_MASK;
    };

    _this.getBCHTypeNumber = function(data) {
      var d = data << 12;
      while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
        d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18) ) );
      }
      return (data << 12) | d;
    };

    _this.getPatternPosition = function(typeNumber) {
      return PATTERN_POSITION_TABLE[typeNumber - 1];
    };

    _this.getMaskFunction = function(maskPattern) {

      switch (maskPattern) {

      case QRMaskPattern.PATTERN000 :
        return function(i, j) { return (i + j) % 2 == 0; };
      case QRMaskPattern.PATTERN001 :
        return function(i, j) { return i % 2 == 0; };
      case QRMaskPattern.PATTERN010 :
        return function(i, j) { return j % 3 == 0; };
      case QRMaskPattern.PATTERN011 :
        return function(i, j) { return (i + j) % 3 == 0; };
      case QRMaskPattern.PATTERN100 :
        return function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 == 0; };
      case QRMaskPattern.PATTERN101 :
        return function(i, j) { return (i * j) % 2 + (i * j) % 3 == 0; };
      case QRMaskPattern.PATTERN110 :
        return function(i, j) { return ( (i * j) % 2 + (i * j) % 3) % 2 == 0; };
      case QRMaskPattern.PATTERN111 :
        return function(i, j) { return ( (i * j) % 3 + (i + j) % 2) % 2 == 0; };

      default :
        throw 'bad maskPattern:' + maskPattern;
      }
    };

    _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
      var a = qrPolynomial([1], 0);
      for (var i = 0; i < errorCorrectLength; i += 1) {
        a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0) );
      }
      return a;
    };

    _this.getLengthInBits = function(mode, type) {

      if (1 <= type && type < 10) {

        // 1 - 9

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 10;
        case QRMode.MODE_ALPHA_NUM : return 9;
        case QRMode.MODE_8BIT_BYTE : return 8;
        case QRMode.MODE_KANJI     : return 8;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 27) {

        // 10 - 26

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 12;
        case QRMode.MODE_ALPHA_NUM : return 11;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 10;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 41) {

        // 27 - 40

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 14;
        case QRMode.MODE_ALPHA_NUM : return 13;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 12;
        default :
          throw 'mode:' + mode;
        }

      } else {
        throw 'type:' + type;
      }
    };

    _this.getLostPoint = function(qrcode) {

      var moduleCount = qrcode.getModuleCount();

      var lostPoint = 0;

      // LEVEL1

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount; col += 1) {

          var sameCount = 0;
          var dark = qrcode.isDark(row, col);

          for (var r = -1; r <= 1; r += 1) {

            if (row + r < 0 || moduleCount <= row + r) {
              continue;
            }

            for (var c = -1; c <= 1; c += 1) {

              if (col + c < 0 || moduleCount <= col + c) {
                continue;
              }

              if (r == 0 && c == 0) {
                continue;
              }

              if (dark == qrcode.isDark(row + r, col + c) ) {
                sameCount += 1;
              }
            }
          }

          if (sameCount > 5) {
            lostPoint += (3 + sameCount - 5);
          }
        }
      };

      // LEVEL2

      for (var row = 0; row < moduleCount - 1; row += 1) {
        for (var col = 0; col < moduleCount - 1; col += 1) {
          var count = 0;
          if (qrcode.isDark(row, col) ) count += 1;
          if (qrcode.isDark(row + 1, col) ) count += 1;
          if (qrcode.isDark(row, col + 1) ) count += 1;
          if (qrcode.isDark(row + 1, col + 1) ) count += 1;
          if (count == 0 || count == 4) {
            lostPoint += 3;
          }
        }
      }

      // LEVEL3

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount - 6; col += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row, col + 1)
              &&  qrcode.isDark(row, col + 2)
              &&  qrcode.isDark(row, col + 3)
              &&  qrcode.isDark(row, col + 4)
              && !qrcode.isDark(row, col + 5)
              &&  qrcode.isDark(row, col + 6) ) {
            lostPoint += 40;
          }
        }
      }

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount - 6; row += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row + 1, col)
              &&  qrcode.isDark(row + 2, col)
              &&  qrcode.isDark(row + 3, col)
              &&  qrcode.isDark(row + 4, col)
              && !qrcode.isDark(row + 5, col)
              &&  qrcode.isDark(row + 6, col) ) {
            lostPoint += 40;
          }
        }
      }

      // LEVEL4

      var darkCount = 0;

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount; row += 1) {
          if (qrcode.isDark(row, col) ) {
            darkCount += 1;
          }
        }
      }

      var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
      lostPoint += ratio * 10;

      return lostPoint;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // QRMath
  //---------------------------------------------------------------------

  var QRMath = function() {

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    // initialize tables
    for (var i = 0; i < 8; i += 1) {
      EXP_TABLE[i] = 1 << i;
    }
    for (var i = 8; i < 256; i += 1) {
      EXP_TABLE[i] = EXP_TABLE[i - 4]
        ^ EXP_TABLE[i - 5]
        ^ EXP_TABLE[i - 6]
        ^ EXP_TABLE[i - 8];
    }
    for (var i = 0; i < 255; i += 1) {
      LOG_TABLE[EXP_TABLE[i] ] = i;
    }

    var _this = {};

    _this.glog = function(n) {

      if (n < 1) {
        throw 'glog(' + n + ')';
      }

      return LOG_TABLE[n];
    };

    _this.gexp = function(n) {

      while (n < 0) {
        n += 255;
      }

      while (n >= 256) {
        n -= 255;
      }

      return EXP_TABLE[n];
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrPolynomial
  //---------------------------------------------------------------------

  function qrPolynomial(num, shift) {

    if (typeof num.length == 'undefined') {
      throw num.length + '/' + shift;
    }

    var _num = function() {
      var offset = 0;
      while (offset < num.length && num[offset] == 0) {
        offset += 1;
      }
      var _num = new Array(num.length - offset + shift);
      for (var i = 0; i < num.length - offset; i += 1) {
        _num[i] = num[i + offset];
      }
      return _num;
    }();

    var _this = {};

    _this.getAt = function(index) {
      return _num[index];
    };

    _this.getLength = function() {
      return _num.length;
    };

    _this.multiply = function(e) {

      var num = new Array(_this.getLength() + e.getLength() - 1);

      for (var i = 0; i < _this.getLength(); i += 1) {
        for (var j = 0; j < e.getLength(); j += 1) {
          num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i) ) + QRMath.glog(e.getAt(j) ) );
        }
      }

      return qrPolynomial(num, 0);
    };

    _this.mod = function(e) {

      if (_this.getLength() - e.getLength() < 0) {
        return _this;
      }

      var ratio = QRMath.glog(_this.getAt(0) ) - QRMath.glog(e.getAt(0) );

      var num = new Array(_this.getLength() );
      for (var i = 0; i < _this.getLength(); i += 1) {
        num[i] = _this.getAt(i);
      }

      for (var i = 0; i < e.getLength(); i += 1) {
        num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i) ) + ratio);
      }

      // recursive call
      return qrPolynomial(num, 0).mod(e);
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // QRRSBlock
  //---------------------------------------------------------------------

  var QRRSBlock = function() {

    var RS_BLOCK_TABLE = [

      // L
      // M
      // Q
      // H

      // 1
      [1, 26, 19],
      [1, 26, 16],
      [1, 26, 13],
      [1, 26, 9],

      // 2
      [1, 44, 34],
      [1, 44, 28],
      [1, 44, 22],
      [1, 44, 16],

      // 3
      [1, 70, 55],
      [1, 70, 44],
      [2, 35, 17],
      [2, 35, 13],

      // 4
      [1, 100, 80],
      [2, 50, 32],
      [2, 50, 24],
      [4, 25, 9],

      // 5
      [1, 134, 108],
      [2, 67, 43],
      [2, 33, 15, 2, 34, 16],
      [2, 33, 11, 2, 34, 12],

      // 6
      [2, 86, 68],
      [4, 43, 27],
      [4, 43, 19],
      [4, 43, 15],

      // 7
      [2, 98, 78],
      [4, 49, 31],
      [2, 32, 14, 4, 33, 15],
      [4, 39, 13, 1, 40, 14],

      // 8
      [2, 121, 97],
      [2, 60, 38, 2, 61, 39],
      [4, 40, 18, 2, 41, 19],
      [4, 40, 14, 2, 41, 15],

      // 9
      [2, 146, 116],
      [3, 58, 36, 2, 59, 37],
      [4, 36, 16, 4, 37, 17],
      [4, 36, 12, 4, 37, 13],

      // 10
      [2, 86, 68, 2, 87, 69],
      [4, 69, 43, 1, 70, 44],
      [6, 43, 19, 2, 44, 20],
      [6, 43, 15, 2, 44, 16],

      // 11
      [4, 101, 81],
      [1, 80, 50, 4, 81, 51],
      [4, 50, 22, 4, 51, 23],
      [3, 36, 12, 8, 37, 13],

      // 12
      [2, 116, 92, 2, 117, 93],
      [6, 58, 36, 2, 59, 37],
      [4, 46, 20, 6, 47, 21],
      [7, 42, 14, 4, 43, 15],

      // 13
      [4, 133, 107],
      [8, 59, 37, 1, 60, 38],
      [8, 44, 20, 4, 45, 21],
      [12, 33, 11, 4, 34, 12],

      // 14
      [3, 145, 115, 1, 146, 116],
      [4, 64, 40, 5, 65, 41],
      [11, 36, 16, 5, 37, 17],
      [11, 36, 12, 5, 37, 13],

      // 15
      [5, 109, 87, 1, 110, 88],
      [5, 65, 41, 5, 66, 42],
      [5, 54, 24, 7, 55, 25],
      [11, 36, 12, 7, 37, 13],

      // 16
      [5, 122, 98, 1, 123, 99],
      [7, 73, 45, 3, 74, 46],
      [15, 43, 19, 2, 44, 20],
      [3, 45, 15, 13, 46, 16],

      // 17
      [1, 135, 107, 5, 136, 108],
      [10, 74, 46, 1, 75, 47],
      [1, 50, 22, 15, 51, 23],
      [2, 42, 14, 17, 43, 15],

      // 18
      [5, 150, 120, 1, 151, 121],
      [9, 69, 43, 4, 70, 44],
      [17, 50, 22, 1, 51, 23],
      [2, 42, 14, 19, 43, 15],

      // 19
      [3, 141, 113, 4, 142, 114],
      [3, 70, 44, 11, 71, 45],
      [17, 47, 21, 4, 48, 22],
      [9, 39, 13, 16, 40, 14],

      // 20
      [3, 135, 107, 5, 136, 108],
      [3, 67, 41, 13, 68, 42],
      [15, 54, 24, 5, 55, 25],
      [15, 43, 15, 10, 44, 16],

      // 21
      [4, 144, 116, 4, 145, 117],
      [17, 68, 42],
      [17, 50, 22, 6, 51, 23],
      [19, 46, 16, 6, 47, 17],

      // 22
      [2, 139, 111, 7, 140, 112],
      [17, 74, 46],
      [7, 54, 24, 16, 55, 25],
      [34, 37, 13],

      // 23
      [4, 151, 121, 5, 152, 122],
      [4, 75, 47, 14, 76, 48],
      [11, 54, 24, 14, 55, 25],
      [16, 45, 15, 14, 46, 16],

      // 24
      [6, 147, 117, 4, 148, 118],
      [6, 73, 45, 14, 74, 46],
      [11, 54, 24, 16, 55, 25],
      [30, 46, 16, 2, 47, 17],

      // 25
      [8, 132, 106, 4, 133, 107],
      [8, 75, 47, 13, 76, 48],
      [7, 54, 24, 22, 55, 25],
      [22, 45, 15, 13, 46, 16],

      // 26
      [10, 142, 114, 2, 143, 115],
      [19, 74, 46, 4, 75, 47],
      [28, 50, 22, 6, 51, 23],
      [33, 46, 16, 4, 47, 17],

      // 27
      [8, 152, 122, 4, 153, 123],
      [22, 73, 45, 3, 74, 46],
      [8, 53, 23, 26, 54, 24],
      [12, 45, 15, 28, 46, 16],

      // 28
      [3, 147, 117, 10, 148, 118],
      [3, 73, 45, 23, 74, 46],
      [4, 54, 24, 31, 55, 25],
      [11, 45, 15, 31, 46, 16],

      // 29
      [7, 146, 116, 7, 147, 117],
      [21, 73, 45, 7, 74, 46],
      [1, 53, 23, 37, 54, 24],
      [19, 45, 15, 26, 46, 16],

      // 30
      [5, 145, 115, 10, 146, 116],
      [19, 75, 47, 10, 76, 48],
      [15, 54, 24, 25, 55, 25],
      [23, 45, 15, 25, 46, 16],

      // 31
      [13, 145, 115, 3, 146, 116],
      [2, 74, 46, 29, 75, 47],
      [42, 54, 24, 1, 55, 25],
      [23, 45, 15, 28, 46, 16],

      // 32
      [17, 145, 115],
      [10, 74, 46, 23, 75, 47],
      [10, 54, 24, 35, 55, 25],
      [19, 45, 15, 35, 46, 16],

      // 33
      [17, 145, 115, 1, 146, 116],
      [14, 74, 46, 21, 75, 47],
      [29, 54, 24, 19, 55, 25],
      [11, 45, 15, 46, 46, 16],

      // 34
      [13, 145, 115, 6, 146, 116],
      [14, 74, 46, 23, 75, 47],
      [44, 54, 24, 7, 55, 25],
      [59, 46, 16, 1, 47, 17],

      // 35
      [12, 151, 121, 7, 152, 122],
      [12, 75, 47, 26, 76, 48],
      [39, 54, 24, 14, 55, 25],
      [22, 45, 15, 41, 46, 16],

      // 36
      [6, 151, 121, 14, 152, 122],
      [6, 75, 47, 34, 76, 48],
      [46, 54, 24, 10, 55, 25],
      [2, 45, 15, 64, 46, 16],

      // 37
      [17, 152, 122, 4, 153, 123],
      [29, 74, 46, 14, 75, 47],
      [49, 54, 24, 10, 55, 25],
      [24, 45, 15, 46, 46, 16],

      // 38
      [4, 152, 122, 18, 153, 123],
      [13, 74, 46, 32, 75, 47],
      [48, 54, 24, 14, 55, 25],
      [42, 45, 15, 32, 46, 16],

      // 39
      [20, 147, 117, 4, 148, 118],
      [40, 75, 47, 7, 76, 48],
      [43, 54, 24, 22, 55, 25],
      [10, 45, 15, 67, 46, 16],

      // 40
      [19, 148, 118, 6, 149, 119],
      [18, 75, 47, 31, 76, 48],
      [34, 54, 24, 34, 55, 25],
      [20, 45, 15, 61, 46, 16]
    ];

    var qrRSBlock = function(totalCount, dataCount) {
      var _this = {};
      _this.totalCount = totalCount;
      _this.dataCount = dataCount;
      return _this;
    };

    var _this = {};

    var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {

      switch(errorCorrectionLevel) {
      case QRErrorCorrectionLevel.L :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
      case QRErrorCorrectionLevel.M :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
      case QRErrorCorrectionLevel.Q :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
      case QRErrorCorrectionLevel.H :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
      default :
        return undefined;
      }
    };

    _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {

      var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);

      if (typeof rsBlock == 'undefined') {
        throw 'bad rs block @ typeNumber:' + typeNumber +
            '/errorCorrectionLevel:' + errorCorrectionLevel;
      }

      var length = rsBlock.length / 3;

      var list = [];

      for (var i = 0; i < length; i += 1) {

        var count = rsBlock[i * 3 + 0];
        var totalCount = rsBlock[i * 3 + 1];
        var dataCount = rsBlock[i * 3 + 2];

        for (var j = 0; j < count; j += 1) {
          list.push(qrRSBlock(totalCount, dataCount) );
        }
      }

      return list;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrBitBuffer
  //---------------------------------------------------------------------

  var qrBitBuffer = function() {

    var _buffer = [];
    var _length = 0;

    var _this = {};

    _this.getBuffer = function() {
      return _buffer;
    };

    _this.getAt = function(index) {
      var bufIndex = Math.floor(index / 8);
      return ( (_buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
    };

    _this.put = function(num, length) {
      for (var i = 0; i < length; i += 1) {
        _this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
      }
    };

    _this.getLengthInBits = function() {
      return _length;
    };

    _this.putBit = function(bit) {

      var bufIndex = Math.floor(_length / 8);
      if (_buffer.length <= bufIndex) {
        _buffer.push(0);
      }

      if (bit) {
        _buffer[bufIndex] |= (0x80 >>> (_length % 8) );
      }

      _length += 1;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrNumber
  //---------------------------------------------------------------------

  var qrNumber = function(data) {

    var _mode = QRMode.MODE_NUMBER;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var data = _data;

      var i = 0;

      while (i + 2 < data.length) {
        buffer.put(strToNum(data.substring(i, i + 3) ), 10);
        i += 3;
      }

      if (i < data.length) {
        if (data.length - i == 1) {
          buffer.put(strToNum(data.substring(i, i + 1) ), 4);
        } else if (data.length - i == 2) {
          buffer.put(strToNum(data.substring(i, i + 2) ), 7);
        }
      }
    };

    var strToNum = function(s) {
      var num = 0;
      for (var i = 0; i < s.length; i += 1) {
        num = num * 10 + chatToNum(s.charAt(i) );
      }
      return num;
    };

    var chatToNum = function(c) {
      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      }
      throw 'illegal char :' + c;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrAlphaNum
  //---------------------------------------------------------------------

  var qrAlphaNum = function(data) {

    var _mode = QRMode.MODE_ALPHA_NUM;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var s = _data;

      var i = 0;

      while (i + 1 < s.length) {
        buffer.put(
          getCode(s.charAt(i) ) * 45 +
          getCode(s.charAt(i + 1) ), 11);
        i += 2;
      }

      if (i < s.length) {
        buffer.put(getCode(s.charAt(i) ), 6);
      }
    };

    var getCode = function(c) {

      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      } else if ('A' <= c && c <= 'Z') {
        return c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
      } else {
        switch (c) {
        case ' ' : return 36;
        case '$' : return 37;
        case '%' : return 38;
        case '*' : return 39;
        case '+' : return 40;
        case '-' : return 41;
        case '.' : return 42;
        case '/' : return 43;
        case ':' : return 44;
        default :
          throw 'illegal char :' + c;
        }
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qr8BitByte
  //---------------------------------------------------------------------

  var qr8BitByte = function(data) {

    var _mode = QRMode.MODE_8BIT_BYTE;
    var _data = data;
    var _bytes = qrcode.stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _bytes.length;
    };

    _this.write = function(buffer) {
      for (var i = 0; i < _bytes.length; i += 1) {
        buffer.put(_bytes[i], 8);
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrKanji
  //---------------------------------------------------------------------

  var qrKanji = function(data) {

    var _mode = QRMode.MODE_KANJI;
    var _data = data;

    var stringToBytes = qrcode.stringToBytesFuncs['SJIS'];
    if (!stringToBytes) {
      throw 'sjis not supported.';
    }
    !function(c, code) {
      // self test for sjis support.
      var test = stringToBytes(c);
      if (test.length != 2 || ( (test[0] << 8) | test[1]) != code) {
        throw 'sjis not supported.';
      }
    }('\u53cb', 0x9746);

    var _bytes = stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return ~~(_bytes.length / 2);
    };

    _this.write = function(buffer) {

      var data = _bytes;

      var i = 0;

      while (i + 1 < data.length) {

        var c = ( (0xff & data[i]) << 8) | (0xff & data[i + 1]);

        if (0x8140 <= c && c <= 0x9FFC) {
          c -= 0x8140;
        } else if (0xE040 <= c && c <= 0xEBBF) {
          c -= 0xC140;
        } else {
          throw 'illegal char at ' + (i + 1) + '/' + c;
        }

        c = ( (c >>> 8) & 0xff) * 0xC0 + (c & 0xff);

        buffer.put(c, 13);

        i += 2;
      }

      if (i < data.length) {
        throw 'illegal char at ' + (i + 1);
      }
    };

    return _this;
  };

  //=====================================================================
  // GIF Support etc.
  //

  //---------------------------------------------------------------------
  // byteArrayOutputStream
  //---------------------------------------------------------------------

  var byteArrayOutputStream = function() {

    var _bytes = [];

    var _this = {};

    _this.writeByte = function(b) {
      _bytes.push(b & 0xff);
    };

    _this.writeShort = function(i) {
      _this.writeByte(i);
      _this.writeByte(i >>> 8);
    };

    _this.writeBytes = function(b, off, len) {
      off = off || 0;
      len = len || b.length;
      for (var i = 0; i < len; i += 1) {
        _this.writeByte(b[i + off]);
      }
    };

    _this.writeString = function(s) {
      for (var i = 0; i < s.length; i += 1) {
        _this.writeByte(s.charCodeAt(i) );
      }
    };

    _this.toByteArray = function() {
      return _bytes;
    };

    _this.toString = function() {
      var s = '';
      s += '[';
      for (var i = 0; i < _bytes.length; i += 1) {
        if (i > 0) {
          s += ',';
        }
        s += _bytes[i];
      }
      s += ']';
      return s;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64EncodeOutputStream
  //---------------------------------------------------------------------

  var base64EncodeOutputStream = function() {

    var _buffer = 0;
    var _buflen = 0;
    var _length = 0;
    var _base64 = '';

    var _this = {};

    var writeEncoded = function(b) {
      _base64 += String.fromCharCode(encode(b & 0x3f) );
    };

    var encode = function(n) {
      if (n < 0) {
        // error.
      } else if (n < 26) {
        return 0x41 + n;
      } else if (n < 52) {
        return 0x61 + (n - 26);
      } else if (n < 62) {
        return 0x30 + (n - 52);
      } else if (n == 62) {
        return 0x2b;
      } else if (n == 63) {
        return 0x2f;
      }
      throw 'n:' + n;
    };

    _this.writeByte = function(n) {

      _buffer = (_buffer << 8) | (n & 0xff);
      _buflen += 8;
      _length += 1;

      while (_buflen >= 6) {
        writeEncoded(_buffer >>> (_buflen - 6) );
        _buflen -= 6;
      }
    };

    _this.flush = function() {

      if (_buflen > 0) {
        writeEncoded(_buffer << (6 - _buflen) );
        _buffer = 0;
        _buflen = 0;
      }

      if (_length % 3 != 0) {
        // padding
        var padlen = 3 - _length % 3;
        for (var i = 0; i < padlen; i += 1) {
          _base64 += '=';
        }
      }
    };

    _this.toString = function() {
      return _base64;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64DecodeInputStream
  //---------------------------------------------------------------------

  var base64DecodeInputStream = function(str) {

    var _str = str;
    var _pos = 0;
    var _buffer = 0;
    var _buflen = 0;

    var _this = {};

    _this.read = function() {

      while (_buflen < 8) {

        if (_pos >= _str.length) {
          if (_buflen == 0) {
            return -1;
          }
          throw 'unexpected end of file./' + _buflen;
        }

        var c = _str.charAt(_pos);
        _pos += 1;

        if (c == '=') {
          _buflen = 0;
          return -1;
        } else if (c.match(/^\s$/) ) {
          // ignore if whitespace.
          continue;
        }

        _buffer = (_buffer << 6) | decode(c.charCodeAt(0) );
        _buflen += 6;
      }

      var n = (_buffer >>> (_buflen - 8) ) & 0xff;
      _buflen -= 8;
      return n;
    };

    var decode = function(c) {
      if (0x41 <= c && c <= 0x5a) {
        return c - 0x41;
      } else if (0x61 <= c && c <= 0x7a) {
        return c - 0x61 + 26;
      } else if (0x30 <= c && c <= 0x39) {
        return c - 0x30 + 52;
      } else if (c == 0x2b) {
        return 62;
      } else if (c == 0x2f) {
        return 63;
      } else {
        throw 'c:' + c;
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // gifImage (B/W)
  //---------------------------------------------------------------------

  var gifImage = function(width, height) {

    var _width = width;
    var _height = height;
    var _data = new Array(width * height);

    var _this = {};

    _this.setPixel = function(x, y, pixel) {
      _data[y * _width + x] = pixel;
    };

    _this.write = function(out) {

      //---------------------------------
      // GIF Signature

      out.writeString('GIF87a');

      //---------------------------------
      // Screen Descriptor

      out.writeShort(_width);
      out.writeShort(_height);

      out.writeByte(0x80); // 2bit
      out.writeByte(0);
      out.writeByte(0);

      //---------------------------------
      // Global Color Map

      // black
      out.writeByte(0x00);
      out.writeByte(0x00);
      out.writeByte(0x00);

      // white
      out.writeByte(0xff);
      out.writeByte(0xff);
      out.writeByte(0xff);

      //---------------------------------
      // Image Descriptor

      out.writeString(',');
      out.writeShort(0);
      out.writeShort(0);
      out.writeShort(_width);
      out.writeShort(_height);
      out.writeByte(0);

      //---------------------------------
      // Local Color Map

      //---------------------------------
      // Raster Data

      var lzwMinCodeSize = 2;
      var raster = getLZWRaster(lzwMinCodeSize);

      out.writeByte(lzwMinCodeSize);

      var offset = 0;

      while (raster.length - offset > 255) {
        out.writeByte(255);
        out.writeBytes(raster, offset, 255);
        offset += 255;
      }

      out.writeByte(raster.length - offset);
      out.writeBytes(raster, offset, raster.length - offset);
      out.writeByte(0x00);

      //---------------------------------
      // GIF Terminator
      out.writeString(';');
    };

    var bitOutputStream = function(out) {

      var _out = out;
      var _bitLength = 0;
      var _bitBuffer = 0;

      var _this = {};

      _this.write = function(data, length) {

        if ( (data >>> length) != 0) {
          throw 'length over';
        }

        while (_bitLength + length >= 8) {
          _out.writeByte(0xff & ( (data << _bitLength) | _bitBuffer) );
          length -= (8 - _bitLength);
          data >>>= (8 - _bitLength);
          _bitBuffer = 0;
          _bitLength = 0;
        }

        _bitBuffer = (data << _bitLength) | _bitBuffer;
        _bitLength = _bitLength + length;
      };

      _this.flush = function() {
        if (_bitLength > 0) {
          _out.writeByte(_bitBuffer);
        }
      };

      return _this;
    };

    var getLZWRaster = function(lzwMinCodeSize) {

      var clearCode = 1 << lzwMinCodeSize;
      var endCode = (1 << lzwMinCodeSize) + 1;
      var bitLength = lzwMinCodeSize + 1;

      // Setup LZWTable
      var table = lzwTable();

      for (var i = 0; i < clearCode; i += 1) {
        table.add(String.fromCharCode(i) );
      }
      table.add(String.fromCharCode(clearCode) );
      table.add(String.fromCharCode(endCode) );

      var byteOut = byteArrayOutputStream();
      var bitOut = bitOutputStream(byteOut);

      // clear code
      bitOut.write(clearCode, bitLength);

      var dataIndex = 0;

      var s = String.fromCharCode(_data[dataIndex]);
      dataIndex += 1;

      while (dataIndex < _data.length) {

        var c = String.fromCharCode(_data[dataIndex]);
        dataIndex += 1;

        if (table.contains(s + c) ) {

          s = s + c;

        } else {

          bitOut.write(table.indexOf(s), bitLength);

          if (table.size() < 0xfff) {

            if (table.size() == (1 << bitLength) ) {
              bitLength += 1;
            }

            table.add(s + c);
          }

          s = c;
        }
      }

      bitOut.write(table.indexOf(s), bitLength);

      // end code
      bitOut.write(endCode, bitLength);

      bitOut.flush();

      return byteOut.toByteArray();
    };

    var lzwTable = function() {

      var _map = {};
      var _size = 0;

      var _this = {};

      _this.add = function(key) {
        if (_this.contains(key) ) {
          throw 'dup key:' + key;
        }
        _map[key] = _size;
        _size += 1;
      };

      _this.size = function() {
        return _size;
      };

      _this.indexOf = function(key) {
        return _map[key];
      };

      _this.contains = function(key) {
        return typeof _map[key] != 'undefined';
      };

      return _this;
    };

    return _this;
  };

  var createDataURL = function(width, height, getPixel) {
    var gif = gifImage(width, height);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        gif.setPixel(x, y, getPixel(x, y) );
      }
    }

    var b = byteArrayOutputStream();
    gif.write(b);

    var base64 = base64EncodeOutputStream();
    var bytes = b.toByteArray();
    for (var i = 0; i < bytes.length; i += 1) {
      base64.writeByte(bytes[i]);
    }
    base64.flush();

    return 'data:image/gif;base64,' + base64;
  };

  //---------------------------------------------------------------------
  // returns qrcode function.

  return qrcode;
}();

// multibyte support
!function() {

  qrcode.stringToBytesFuncs['UTF-8'] = function(s) {
    // http://stackoverflow.com/questions/18729405/how-to-convert-utf8-string-to-byte-array
    function toUTF8Array(str) {
      var utf8 = [];
      for (var i=0; i < str.length; i++) {
        var charcode = str.charCodeAt(i);
        if (charcode < 0x80) utf8.push(charcode);
        else if (charcode < 0x800) {
          utf8.push(0xc0 | (charcode >> 6),
              0x80 | (charcode & 0x3f));
        }
        else if (charcode < 0xd800 || charcode >= 0xe000) {
          utf8.push(0xe0 | (charcode >> 12),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
        // surrogate pair
        else {
          i++;
          // UTF-16 encodes 0x10000-0x10FFFF by
          // subtracting 0x10000 and splitting the
          // 20 bits of 0x0-0xFFFFF into two halves
          charcode = 0x10000 + (((charcode & 0x3ff)<<10)
            | (str.charCodeAt(i) & 0x3ff));
          utf8.push(0xf0 | (charcode >>18),
              0x80 | ((charcode>>12) & 0x3f),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
      }
      return utf8;
    }
    return toUTF8Array(s);
  };

}();

(function (factory) {
  if (typeof define === 'function' && define.amd) {
      define([], factory);
  } else if (typeof exports === 'object') {
      module.exports = factory();
  }
}(function () {
    return qrcode;
}));

!function(qrcode) {

  //---------------------------------------------------------------------
  // overwrite qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

}(qrcode);

const APP_VERSION = "1.1.8";
const RSA_LIBRARY = "!function(t,e){\"object\"==typeof exports&&\"object\"==typeof module?module.exports=e():\"function\"==typeof define&&define.amd?define([],e):\"object\"==typeof exports?exports.JSEncrypt=e():t.JSEncrypt=e()}(this,function(){return function(){var t={606:function(t){var e,r,i=t.exports={};function n(){throw new Error(\"setTimeout has not been defined\")}function s(){throw new Error(\"clearTimeout has not been defined\")}function o(t){if(e===setTimeout)return setTimeout(t,0);if((e===n||!e)&&setTimeout)return e=setTimeout,setTimeout(t,0);try{return e(t,0)}catch(r){try{return e.call(null,t,0)}catch(r){return e.call(this,t,0)}}}!function(){try{e=\"function\"==typeof setTimeout?setTimeout:n}catch(t){e=n}try{r=\"function\"==typeof clearTimeout?clearTimeout:s}catch(t){r=s}}();var h,a=[],u=!1,c=-1;function f(){u&&h&&(u=!1,h.length?a=h.concat(a):c=-1,a.length&&l())}function l(){if(!u){var t=o(f);u=!0;for(var e=a.length;e;){for(h=a,a=[];++c<e;)h&&h[c].run();c=-1,e=a.length}h=null,u=!1,function(t){if(r===clearTimeout)return clearTimeout(t);if((r===s||!r)&&clearTimeout)return r=clearTimeout,clearTimeout(t);try{return r(t)}catch(e){try{return r.call(null,t)}catch(e){return r.call(this,t)}}}(t)}}function p(t,e){this.fun=t,this.array=e}function g(){}i.nextTick=function(t){var e=new Array(arguments.length-1);if(arguments.length>1)for(var r=1;r<arguments.length;r++)e[r-1]=arguments[r];a.push(new p(t,e)),1!==a.length||u||o(l)},p.prototype.run=function(){this.fun.apply(null,this.array)},i.title=\"browser\",i.browser=!0,i.env={},i.argv=[],i.version=\"\",i.versions={},i.on=g,i.addListener=g,i.once=g,i.off=g,i.removeListener=g,i.removeAllListeners=g,i.emit=g,i.prependListener=g,i.prependOnceListener=g,i.listeners=function(t){return[]},i.binding=function(t){throw new Error(\"process.binding is not supported\")},i.cwd=function(){return\"/\"},i.chdir=function(t){throw new Error(\"process.chdir is not supported\")},i.umask=function(){return 0}}},e={};function r(i){var n=e[i];if(void 0!==n)return n.exports;var s=e[i]={exports:{}};return t[i](s,s.exports,r),s.exports}r.d=function(t,e){for(var i in e)r.o(e,i)&&!r.o(t,i)&&Object.defineProperty(t,i,{enumerable:!0,get:e[i]})},r.o=function(t,e){return Object.prototype.hasOwnProperty.call(t,e)};var i={};return function(){\"use strict\";r.d(i,{default:function(){return Et}});function t(t){return\"0123456789abcdefghijklmnopqrstuvwxyz\".charAt(t)}function e(t,e){return t&e}function n(t,e){return t|e}function s(t,e){return t^e}function o(t,e){return t&~e}function h(t){if(0==t)return-1;var e=0;return 65535&t||(t>>=16,e+=16),255&t||(t>>=8,e+=8),15&t||(t>>=4,e+=4),3&t||(t>>=2,e+=2),1&t||++e,e}function a(t){for(var e=0;0!=t;)t&=t-1,++e;return e}var u,c=\"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/\";function f(t){var e,r,i=\"\";for(e=0;e+3<=t.length;e+=3)r=parseInt(t.substring(e,e+3),16),i+=c.charAt(r>>6)+c.charAt(63&r);for(e+1==t.length?(r=parseInt(t.substring(e,e+1),16),i+=c.charAt(r<<2)):e+2==t.length&&(r=parseInt(t.substring(e,e+2),16),i+=c.charAt(r>>2)+c.charAt((3&r)<<4));(3&i.length)>0;)i+=\"=\";return i}function l(e){var r,i=\"\",n=0,s=0;for(r=0;r<e.length&&\"=\"!=e.charAt(r);++r){var o=c.indexOf(e.charAt(r));o<0||(0==n?(i+=t(o>>2),s=3&o,n=1):1==n?(i+=t(s<<2|o>>4),s=15&o,n=2):2==n?(i+=t(s),i+=t(o>>2),s=3&o,n=3):(i+=t(s<<2|o>>4),i+=t(15&o),n=0))}return 1==n&&(i+=t(s<<2)),i}var p,g=function(t){var e;if(void 0===u){var r=\"0123456789ABCDEF\",i=\" \\f\\n\\r\\t \\u2028\\u2029\";for(u={},e=0;e<16;++e)u[r.charAt(e)]=e;for(r=r.toLowerCase(),e=10;e<16;++e)u[r.charAt(e)]=e;for(e=0;e<8;++e)u[i.charAt(e)]=-1}var n=[],s=0,o=0;for(e=0;e<t.length;++e){var h=t.charAt(e);if(\"=\"==h)break;if(-1!=(h=u[h])){if(void 0===h)throw new Error(\"Illegal character at offset \"+e);s|=h,++o>=2?(n[n.length]=s,s=0,o=0):s<<=4}}if(o)throw new Error(\"Hex encoding incomplete: 4 bits missing\");return n},d={decode:function(t){var e;if(void 0===p){var r=\"= \\f\\n\\r\\t \\u2028\\u2029\";for(p=Object.create(null),e=0;e<64;++e)p[\"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/\".charAt(e)]=e;for(p[\"-\"]=62,p._=63,e=0;e<9;++e)p[r.charAt(e)]=-1}var i=[],n=0,s=0;for(e=0;e<t.length;++e){var o=t.charAt(e);if(\"=\"==o)break;if(-1!=(o=p[o])){if(void 0===o)throw new Error(\"Illegal character at offset \"+e);n|=o,++s>=4?(i[i.length]=n>>16,i[i.length]=n>>8&255,i[i.length]=255&n,n=0,s=0):n<<=6}}switch(s){case 1:throw new Error(\"Base64 encoding incomplete: at least 2 bits missing\");case 2:i[i.length]=n>>10;break;case 3:i[i.length]=n>>16,i[i.length]=n>>8&255}return i},re:/-----BEGIN [^-]+-----([A-Za-z0-9+\\/=\\s]+)-----END [^-]+-----|begin-base64[^\\n]+\\n([A-Za-z0-9+\\/=\\s]+)====/,unarmor:function(t){var e=d.re.exec(t);if(e)if(e[1])t=e[1];else{if(!e[2])throw new Error(\"RegExp out of sync\");t=e[2]}return d.decode(t)}},v=1e13,y=function(){function t(t){this.buf=[+t||0]}return t.prototype.mulAdd=function(t,e){var r,i,n=this.buf,s=n.length;for(r=0;r<s;++r)(i=n[r]*t+e)<v?e=0:i-=(e=0|i/v)*v,n[r]=i;e>0&&(n[r]=e)},t.prototype.sub=function(t){var e,r,i=this.buf,n=i.length;for(e=0;e<n;++e)(r=i[e]-t)<0?(r+=v,t=1):t=0,i[e]=r;for(;0===i[i.length-1];)i.pop()},t.prototype.toString=function(t){if(10!=(t||10))throw new Error(\"only base 10 is supported\");for(var e=this.buf,r=e[e.length-1].toString(),i=e.length-2;i>=0;--i)r+=(v+e[i]).toString().substring(1);return r},t.prototype.valueOf=function(){for(var t=this.buf,e=0,r=t.length-1;r>=0;--r)e=e*v+t[r];return e},t.prototype.simplify=function(){var t=this.buf;return 1==t.length?t[0]:this},t}(),m=/^(\\d\\d)(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])([01]\\d|2[0-3])(?:([0-5]\\d)(?:([0-5]\\d)(?:[.,](\\d{1,3}))?)?)?(Z|[-+](?:[0]\\d|1[0-2])([0-5]\\d)?)?$/,b=/^(\\d\\d\\d\\d)(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])([01]\\d|2[0-3])(?:([0-5]\\d)(?:([0-5]\\d)(?:[.,](\\d{1,3}))?)?)?(Z|[-+](?:[0]\\d|1[0-2])([0-5]\\d)?)?$/;function T(t,e){return t.length>e&&(t=t.substring(0,e)+\"…\"),t}var S,E=function(){function t(e,r){this.hexDigits=\"0123456789ABCDEF\",e instanceof t?(this.enc=e.enc,this.pos=e.pos):(this.enc=e,this.pos=r)}return t.prototype.get=function(t){if(void 0===t&&(t=this.pos++),t>=this.enc.length)throw new Error(\"Requesting byte offset \".concat(t,\" on a stream of length \").concat(this.enc.length));return\"string\"==typeof this.enc?this.enc.charCodeAt(t):this.enc[t]},t.prototype.hexByte=function(t){return this.hexDigits.charAt(t>>4&15)+this.hexDigits.charAt(15&t)},t.prototype.hexDump=function(t,e,r){for(var i=\"\",n=t;n<e;++n)if(i+=this.hexByte(this.get(n)),!0!==r)switch(15&n){case 7:i+=\"  \";break;case 15:i+=\"\\n\";break;default:i+=\" \"}return i},t.prototype.isASCII=function(t,e){for(var r=t;r<e;++r){var i=this.get(r);if(i<32||i>176)return!1}return!0},t.prototype.parseStringISO=function(t,e){for(var r=\"\",i=t;i<e;++i)r+=String.fromCharCode(this.get(i));return r},t.prototype.parseStringUTF=function(t,e){for(var r=\"\",i=t;i<e;){var n=this.get(i++);r+=n<128?String.fromCharCode(n):n>191&&n<224?String.fromCharCode((31&n)<<6|63&this.get(i++)):String.fromCharCode((15&n)<<12|(63&this.get(i++))<<6|63&this.get(i++))}return r},t.prototype.parseStringBMP=function(t,e){for(var r,i,n=\"\",s=t;s<e;)r=this.get(s++),i=this.get(s++),n+=String.fromCharCode(r<<8|i);return n},t.prototype.parseTime=function(t,e,r){var i=this.parseStringISO(t,e),n=(r?m:b).exec(i);return n?(r&&(n[1]=+n[1],n[1]+=+n[1]<70?2e3:1900),i=n[1]+\"-\"+n[2]+\"-\"+n[3]+\" \"+n[4],n[5]&&(i+=\":\"+n[5],n[6]&&(i+=\":\"+n[6],n[7]&&(i+=\".\"+n[7]))),n[8]&&(i+=\" UTC\",\"Z\"!=n[8]&&(i+=n[8],n[9]&&(i+=\":\"+n[9]))),i):\"Unrecognized time: \"+i},t.prototype.parseInteger=function(t,e){for(var r,i=this.get(t),n=i>127,s=n?255:0,o=\"\";i==s&&++t<e;)i=this.get(t);if(0===(r=e-t))return n?-1:0;if(r>4){for(o=i,r<<=3;!(128&(+o^s));)o=+o<<1,--r;o=\"(\"+r+\" bit)\\n\"}n&&(i-=256);for(var h=new y(i),a=t+1;a<e;++a)h.mulAdd(256,this.get(a));return o+h.toString()},t.prototype.parseBitString=function(t,e,r){for(var i=this.get(t),n=\"(\"+((e-t-1<<3)-i)+\" bit)\\n\",s=\"\",o=t+1;o<e;++o){for(var h=this.get(o),a=o==e-1?i:0,u=7;u>=a;--u)s+=h>>u&1?\"1\":\"0\";if(s.length>r)return n+T(s,r)}return n+s},t.prototype.parseOctetString=function(t,e,r){if(this.isASCII(t,e))return T(this.parseStringISO(t,e),r);var i=e-t,n=\"(\"+i+\" byte)\\n\";i>(r/=2)&&(e=t+r);for(var s=t;s<e;++s)n+=this.hexByte(this.get(s));return i>r&&(n+=\"…\"),n},t.prototype.parseOID=function(t,e,r){for(var i=\"\",n=new y,s=0,o=t;o<e;++o){var h=this.get(o);if(n.mulAdd(128,127&h),s+=7,!(128&h)){if(\"\"===i)if((n=n.simplify())instanceof y)n.sub(80),i=\"2.\"+n.toString();else{var a=n<80?n<40?0:1:2;i=a+\".\"+(n-40*a)}else i+=\".\"+n.toString();if(i.length>r)return T(i,r);n=new y,s=0}}return s>0&&(i+=\".incomplete\"),i},t}(),w=function(){function t(t,e,r,i,n){if(!(i instanceof D))throw new Error(\"Invalid tag value.\");this.stream=t,this.header=e,this.length=r,this.tag=i,this.sub=n}return t.prototype.typeName=function(){switch(this.tag.tagClass){case 0:switch(this.tag.tagNumber){case 0:return\"EOC\";case 1:return\"BOOLEAN\";case 2:return\"INTEGER\";case 3:return\"BIT_STRING\";case 4:return\"OCTET_STRING\";case 5:return\"NULL\";case 6:return\"OBJECT_IDENTIFIER\";case 7:return\"ObjectDescriptor\";case 8:return\"EXTERNAL\";case 9:return\"REAL\";case 10:return\"ENUMERATED\";case 11:return\"EMBEDDED_PDV\";case 12:return\"UTF8String\";case 16:return\"SEQUENCE\";case 17:return\"SET\";case 18:return\"NumericString\";case 19:return\"PrintableString\";case 20:return\"TeletexString\";case 21:return\"VideotexString\";case 22:return\"IA5String\";case 23:return\"UTCTime\";case 24:return\"GeneralizedTime\";case 25:return\"GraphicString\";case 26:return\"VisibleString\";case 27:return\"GeneralString\";case 28:return\"UniversalString\";case 30:return\"BMPString\"}return\"Universal_\"+this.tag.tagNumber.toString();case 1:return\"Application_\"+this.tag.tagNumber.toString();case 2:return\"[\"+this.tag.tagNumber.toString()+\"]\";case 3:return\"Private_\"+this.tag.tagNumber.toString()}},t.prototype.content=function(t){if(void 0===this.tag)return null;void 0===t&&(t=1/0);var e=this.posContent(),r=Math.abs(this.length);if(!this.tag.isUniversal())return null!==this.sub?\"(\"+this.sub.length+\" elem)\":this.stream.parseOctetString(e,e+r,t);switch(this.tag.tagNumber){case 1:return 0===this.stream.get(e)?\"false\":\"true\";case 2:return this.stream.parseInteger(e,e+r);case 3:return this.sub?\"(\"+this.sub.length+\" elem)\":this.stream.parseBitString(e,e+r,t);case 4:return this.sub?\"(\"+this.sub.length+\" elem)\":this.stream.parseOctetString(e,e+r,t);case 6:return this.stream.parseOID(e,e+r,t);case 16:case 17:return null!==this.sub?\"(\"+this.sub.length+\" elem)\":\"(no elem)\";case 12:return T(this.stream.parseStringUTF(e,e+r),t);case 18:case 19:case 20:case 21:case 22:case 26:return T(this.stream.parseStringISO(e,e+r),t);case 30:return T(this.stream.parseStringBMP(e,e+r),t);case 23:case 24:return this.stream.parseTime(e,e+r,23==this.tag.tagNumber)}return null},t.prototype.toString=function(){return this.typeName()+\"@\"+this.stream.pos+\"[header:\"+this.header+\",length:\"+this.length+\",sub:\"+(null===this.sub?\"null\":this.sub.length)+\"]\"},t.prototype.toPrettyString=function(t){void 0===t&&(t=\"\");var e=t+this.typeName()+\" @\"+this.stream.pos;if(this.length>=0&&(e+=\"+\"),e+=this.length,this.tag.tagConstructed?e+=\" (constructed)\":!this.tag.isUniversal()||3!=this.tag.tagNumber&&4!=this.tag.tagNumber||null===this.sub||(e+=\" (encapsulates)\"),e+=\"\\n\",null!==this.sub){t+=\"  \";for(var r=0,i=this.sub.length;r<i;++r)e+=this.sub[r].toPrettyString(t)}return e},t.prototype.posStart=function(){return this.stream.pos},t.prototype.posContent=function(){return this.stream.pos+this.header},t.prototype.posEnd=function(){return this.stream.pos+this.header+Math.abs(this.length)},t.prototype.toHexString=function(){return this.stream.hexDump(this.posStart(),this.posEnd(),!0)},t.decodeLength=function(t){var e=t.get(),r=127&e;if(r==e)return r;if(r>6)throw new Error(\"Length over 48 bits not supported at position \"+(t.pos-1));if(0===r)return null;e=0;for(var i=0;i<r;++i)e=256*e+t.get();return e},t.prototype.getHexStringValue=function(){var t=this.toHexString(),e=2*this.header,r=2*this.length;return t.substring(e,e+r)},t.decode=function(e){var r;r=e instanceof E?e:new E(e,0);var i=new E(r),n=new D(r),s=t.decodeLength(r),o=r.pos,h=o-i.pos,a=null,u=function(){var e=[];if(null!==s){for(var i=o+s;r.pos<i;)e[e.length]=t.decode(r);if(r.pos!=i)throw new Error(\"Content size is not correct for container starting at offset \"+o)}else try{for(;;){var n=t.decode(r);if(n.tag.isEOC())break;e[e.length]=n}s=o-r.pos}catch(t){throw new Error(\"Exception while decoding undefined length content: \"+t)}return e};if(n.tagConstructed)a=u();else if(n.isUniversal()&&(3==n.tagNumber||4==n.tagNumber))try{if(3==n.tagNumber&&0!=r.get())throw new Error(\"BIT STRINGs with unused bits cannot encapsulate.\");a=u();for(var c=0;c<a.length;++c)if(a[c].tag.isEOC())throw new Error(\"EOC is not supposed to be actual content.\")}catch(t){a=null}if(null===a){if(null===s)throw new Error(\"We can't skip over an invalid tag with undefined length at offset \"+o);r.pos=o+Math.abs(s)}return new t(i,h,s,n,a)},t}(),D=function(){function t(t){var e=t.get();if(this.tagClass=e>>6,this.tagConstructed=!!(32&e),this.tagNumber=31&e,31==this.tagNumber){var r=new y;do{e=t.get(),r.mulAdd(128,127&e)}while(128&e);this.tagNumber=r.simplify()}}return t.prototype.isUniversal=function(){return 0===this.tagClass},t.prototype.isEOC=function(){return 0===this.tagClass&&0===this.tagNumber},t}(),x=[2,3,5,7,11,13,17,19,23,29,31,37,41,43,47,53,59,61,67,71,73,79,83,89,97,101,103,107,109,113,127,131,137,139,149,151,157,163,167,173,179,181,191,193,197,199,211,223,227,229,233,239,241,251,257,263,269,271,277,281,283,293,307,311,313,317,331,337,347,349,353,359,367,373,379,383,389,397,401,409,419,421,431,433,439,443,449,457,461,463,467,479,487,491,499,503,509,521,523,541,547,557,563,569,571,577,587,593,599,601,607,613,617,619,631,641,643,647,653,659,661,673,677,683,691,701,709,719,727,733,739,743,751,757,761,769,773,787,797,809,811,821,823,827,829,839,853,857,859,863,877,881,883,887,907,911,919,929,937,941,947,953,967,971,977,983,991,997],R=(1<<26)/x[x.length-1],A=function(){function r(t,e,r){null!=t&&(\"number\"==typeof t?this.fromNumber(t,e,r):null==e&&\"string\"!=typeof t?this.fromString(t,256):this.fromString(t,e))}return r.prototype.toString=function(e){if(this.s<0)return\"-\"+this.negate().toString(e);var r;if(16==e)r=4;else if(8==e)r=3;else if(2==e)r=1;else if(32==e)r=5;else{if(4!=e)return this.toRadix(e);r=2}var i,n=(1<<r)-1,s=!1,o=\"\",h=this.t,a=this.DB-h*this.DB%r;if(h-- >0)for(a<this.DB&&(i=this[h]>>a)>0&&(s=!0,o=t(i));h>=0;)a<r?(i=(this[h]&(1<<a)-1)<<r-a,i|=this[--h]>>(a+=this.DB-r)):(i=this[h]>>(a-=r)&n,a<=0&&(a+=this.DB,--h)),i>0&&(s=!0),s&&(o+=t(i));return s?o:\"0\"},r.prototype.negate=function(){var t=N();return r.ZERO.subTo(this,t),t},r.prototype.abs=function(){return this.s<0?this.negate():this},r.prototype.compareTo=function(t){var e=this.s-t.s;if(0!=e)return e;var r=this.t;if(0!=(e=r-t.t))return this.s<0?-e:e;for(;--r>=0;)if(0!=(e=this[r]-t[r]))return e;return 0},r.prototype.bitLength=function(){return this.t<=0?0:this.DB*(this.t-1)+F(this[this.t-1]^this.s&this.DM)},r.prototype.mod=function(t){var e=N();return this.abs().divRemTo(t,null,e),this.s<0&&e.compareTo(r.ZERO)>0&&t.subTo(e,e),e},r.prototype.modPowInt=function(t,e){var r;return r=t<256||e.isEven()?new O(e):new V(e),this.exp(t,r)},r.prototype.clone=function(){var t=N();return this.copyTo(t),t},r.prototype.intValue=function(){if(this.s<0){if(1==this.t)return this[0]-this.DV;if(0==this.t)return-1}else{if(1==this.t)return this[0];if(0==this.t)return 0}return(this[1]&(1<<32-this.DB)-1)<<this.DB|this[0]},r.prototype.byteValue=function(){return 0==this.t?this.s:this[0]<<24>>24},r.prototype.shortValue=function(){return 0==this.t?this.s:this[0]<<16>>16},r.prototype.signum=function(){return this.s<0?-1:this.t<=0||1==this.t&&this[0]<=0?0:1},r.prototype.toByteArray=function(){var t=this.t,e=[];e[0]=this.s;var r,i=this.DB-t*this.DB%8,n=0;if(t-- >0)for(i<this.DB&&(r=this[t]>>i)!=(this.s&this.DM)>>i&&(e[n++]=r|this.s<<this.DB-i);t>=0;)i<8?(r=(this[t]&(1<<i)-1)<<8-i,r|=this[--t]>>(i+=this.DB-8)):(r=this[t]>>(i-=8)&255,i<=0&&(i+=this.DB,--t)),128&r&&(r|=-256),0==n&&(128&this.s)!=(128&r)&&++n,(n>0||r!=this.s)&&(e[n++]=r);return e},r.prototype.equals=function(t){return 0==this.compareTo(t)},r.prototype.min=function(t){return this.compareTo(t)<0?this:t},r.prototype.max=function(t){return this.compareTo(t)>0?this:t},r.prototype.and=function(t){var r=N();return this.bitwiseTo(t,e,r),r},r.prototype.or=function(t){var e=N();return this.bitwiseTo(t,n,e),e},r.prototype.xor=function(t){var e=N();return this.bitwiseTo(t,s,e),e},r.prototype.andNot=function(t){var e=N();return this.bitwiseTo(t,o,e),e},r.prototype.not=function(){for(var t=N(),e=0;e<this.t;++e)t[e]=this.DM&~this[e];return t.t=this.t,t.s=~this.s,t},r.prototype.shiftLeft=function(t){var e=N();return t<0?this.rShiftTo(-t,e):this.lShiftTo(t,e),e},r.prototype.shiftRight=function(t){var e=N();return t<0?this.lShiftTo(-t,e):this.rShiftTo(t,e),e},r.prototype.getLowestSetBit=function(){for(var t=0;t<this.t;++t)if(0!=this[t])return t*this.DB+h(this[t]);return this.s<0?this.t*this.DB:-1},r.prototype.bitCount=function(){for(var t=0,e=this.s&this.DM,r=0;r<this.t;++r)t+=a(this[r]^e);return t},r.prototype.testBit=function(t){var e=Math.floor(t/this.DB);return e>=this.t?0!=this.s:!!(this[e]&1<<t%this.DB)},r.prototype.setBit=function(t){return this.changeBit(t,n)},r.prototype.clearBit=function(t){return this.changeBit(t,o)},r.prototype.flipBit=function(t){return this.changeBit(t,s)},r.prototype.add=function(t){var e=N();return this.addTo(t,e),e},r.prototype.subtract=function(t){var e=N();return this.subTo(t,e),e},r.prototype.multiply=function(t){var e=N();return this.multiplyTo(t,e),e},r.prototype.divide=function(t){var e=N();return this.divRemTo(t,e,null),e},r.prototype.remainder=function(t){var e=N();return this.divRemTo(t,null,e),e},r.prototype.divideAndRemainder=function(t){var e=N(),r=N();return this.divRemTo(t,e,r),[e,r]},r.prototype.modPow=function(t,e){var r,i,n=t.bitLength(),s=H(1);if(n<=0)return s;r=n<18?1:n<48?3:n<144?4:n<768?5:6,i=n<8?new O(e):e.isEven()?new I(e):new V(e);var o=[],h=3,a=r-1,u=(1<<r)-1;if(o[1]=i.convert(this),r>1){var c=N();for(i.sqrTo(o[1],c);h<=u;)o[h]=N(),i.mulTo(c,o[h-2],o[h]),h+=2}var f,l,p=t.t-1,g=!0,d=N();for(n=F(t[p])-1;p>=0;){for(n>=a?f=t[p]>>n-a&u:(f=(t[p]&(1<<n+1)-1)<<a-n,p>0&&(f|=t[p-1]>>this.DB+n-a)),h=r;!(1&f);)f>>=1,--h;if((n-=h)<0&&(n+=this.DB,--p),g)o[f].copyTo(s),g=!1;else{for(;h>1;)i.sqrTo(s,d),i.sqrTo(d,s),h-=2;h>0?i.sqrTo(s,d):(l=s,s=d,d=l),i.mulTo(d,o[f],s)}for(;p>=0&&!(t[p]&1<<n);)i.sqrTo(s,d),l=s,s=d,d=l,--n<0&&(n=this.DB-1,--p)}return i.revert(s)},r.prototype.modInverse=function(t){var e=t.isEven();if(this.isEven()&&e||0==t.signum())return r.ZERO;for(var i=t.clone(),n=this.clone(),s=H(1),o=H(0),h=H(0),a=H(1);0!=i.signum();){for(;i.isEven();)i.rShiftTo(1,i),e?(s.isEven()&&o.isEven()||(s.addTo(this,s),o.subTo(t,o)),s.rShiftTo(1,s)):o.isEven()||o.subTo(t,o),o.rShiftTo(1,o);for(;n.isEven();)n.rShiftTo(1,n),e?(h.isEven()&&a.isEven()||(h.addTo(this,h),a.subTo(t,a)),h.rShiftTo(1,h)):a.isEven()||a.subTo(t,a),a.rShiftTo(1,a);i.compareTo(n)>=0?(i.subTo(n,i),e&&s.subTo(h,s),o.subTo(a,o)):(n.subTo(i,n),e&&h.subTo(s,h),a.subTo(o,a))}return 0!=n.compareTo(r.ONE)?r.ZERO:a.compareTo(t)>=0?a.subtract(t):a.signum()<0?(a.addTo(t,a),a.signum()<0?a.add(t):a):a},r.prototype.pow=function(t){return this.exp(t,new B)},r.prototype.gcd=function(t){var e=this.s<0?this.negate():this.clone(),r=t.s<0?t.negate():t.clone();if(e.compareTo(r)<0){var i=e;e=r,r=i}var n=e.getLowestSetBit(),s=r.getLowestSetBit();if(s<0)return e;for(n<s&&(s=n),s>0&&(e.rShiftTo(s,e),r.rShiftTo(s,r));e.signum()>0;)(n=e.getLowestSetBit())>0&&e.rShiftTo(n,e),(n=r.getLowestSetBit())>0&&r.rShiftTo(n,r),e.compareTo(r)>=0?(e.subTo(r,e),e.rShiftTo(1,e)):(r.subTo(e,r),r.rShiftTo(1,r));return s>0&&r.lShiftTo(s,r),r},r.prototype.isProbablePrime=function(t){var e,r=this.abs();if(1==r.t&&r[0]<=x[x.length-1]){for(e=0;e<x.length;++e)if(r[0]==x[e])return!0;return!1}if(r.isEven())return!1;for(e=1;e<x.length;){for(var i=x[e],n=e+1;n<x.length&&i<R;)i*=x[n++];for(i=r.modInt(i);e<n;)if(i%x[e++]==0)return!1}return r.millerRabin(t)},r.prototype.copyTo=function(t){for(var e=this.t-1;e>=0;--e)t[e]=this[e];t.t=this.t,t.s=this.s},r.prototype.fromInt=function(t){this.t=1,this.s=t<0?-1:0,t>0?this[0]=t:t<-1?this[0]=t+this.DV:this.t=0},r.prototype.fromString=function(t,e){var i;if(16==e)i=4;else if(8==e)i=3;else if(256==e)i=8;else if(2==e)i=1;else if(32==e)i=5;else{if(4!=e)return void this.fromRadix(t,e);i=2}this.t=0,this.s=0;for(var n=t.length,s=!1,o=0;--n>=0;){var h=8==i?255&+t[n]:C(t,n);h<0?\"-\"==t.charAt(n)&&(s=!0):(s=!1,0==o?this[this.t++]=h:o+i>this.DB?(this[this.t-1]|=(h&(1<<this.DB-o)-1)<<o,this[this.t++]=h>>this.DB-o):this[this.t-1]|=h<<o,(o+=i)>=this.DB&&(o-=this.DB))}8==i&&128&+t[0]&&(this.s=-1,o>0&&(this[this.t-1]|=(1<<this.DB-o)-1<<o)),this.clamp(),s&&r.ZERO.subTo(this,this)},r.prototype.clamp=function(){for(var t=this.s&this.DM;this.t>0&&this[this.t-1]==t;)--this.t},r.prototype.dlShiftTo=function(t,e){var r;for(r=this.t-1;r>=0;--r)e[r+t]=this[r];for(r=t-1;r>=0;--r)e[r]=0;e.t=this.t+t,e.s=this.s},r.prototype.drShiftTo=function(t,e){for(var r=t;r<this.t;++r)e[r-t]=this[r];e.t=Math.max(this.t-t,0),e.s=this.s},r.prototype.lShiftTo=function(t,e){for(var r=t%this.DB,i=this.DB-r,n=(1<<i)-1,s=Math.floor(t/this.DB),o=this.s<<r&this.DM,h=this.t-1;h>=0;--h)e[h+s+1]=this[h]>>i|o,o=(this[h]&n)<<r;for(h=s-1;h>=0;--h)e[h]=0;e[s]=o,e.t=this.t+s+1,e.s=this.s,e.clamp()},r.prototype.rShiftTo=function(t,e){e.s=this.s;var r=Math.floor(t/this.DB);if(r>=this.t)e.t=0;else{var i=t%this.DB,n=this.DB-i,s=(1<<i)-1;e[0]=this[r]>>i;for(var o=r+1;o<this.t;++o)e[o-r-1]|=(this[o]&s)<<n,e[o-r]=this[o]>>i;i>0&&(e[this.t-r-1]|=(this.s&s)<<n),e.t=this.t-r,e.clamp()}},r.prototype.subTo=function(t,e){for(var r=0,i=0,n=Math.min(t.t,this.t);r<n;)i+=this[r]-t[r],e[r++]=i&this.DM,i>>=this.DB;if(t.t<this.t){for(i-=t.s;r<this.t;)i+=this[r],e[r++]=i&this.DM,i>>=this.DB;i+=this.s}else{for(i+=this.s;r<t.t;)i-=t[r],e[r++]=i&this.DM,i>>=this.DB;i-=t.s}e.s=i<0?-1:0,i<-1?e[r++]=this.DV+i:i>0&&(e[r++]=i),e.t=r,e.clamp()},r.prototype.multiplyTo=function(t,e){var i=this.abs(),n=t.abs(),s=i.t;for(e.t=s+n.t;--s>=0;)e[s]=0;for(s=0;s<n.t;++s)e[s+i.t]=i.am(0,n[s],e,s,0,i.t);e.s=0,e.clamp(),this.s!=t.s&&r.ZERO.subTo(e,e)},r.prototype.squareTo=function(t){for(var e=this.abs(),r=t.t=2*e.t;--r>=0;)t[r]=0;for(r=0;r<e.t-1;++r){var i=e.am(r,e[r],t,2*r,0,1);(t[r+e.t]+=e.am(r+1,2*e[r],t,2*r+1,i,e.t-r-1))>=e.DV&&(t[r+e.t]-=e.DV,t[r+e.t+1]=1)}t.t>0&&(t[t.t-1]+=e.am(r,e[r],t,2*r,0,1)),t.s=0,t.clamp()},r.prototype.divRemTo=function(t,e,i){var n=t.abs();if(!(n.t<=0)){var s=this.abs();if(s.t<n.t)return null!=e&&e.fromInt(0),void(null!=i&&this.copyTo(i));null==i&&(i=N());var o=N(),h=this.s,a=t.s,u=this.DB-F(n[n.t-1]);u>0?(n.lShiftTo(u,o),s.lShiftTo(u,i)):(n.copyTo(o),s.copyTo(i));var c=o.t,f=o[c-1];if(0!=f){var l=f*(1<<this.F1)+(c>1?o[c-2]>>this.F2:0),p=this.FV/l,g=(1<<this.F1)/l,d=1<<this.F2,v=i.t,y=v-c,m=null==e?N():e;for(o.dlShiftTo(y,m),i.compareTo(m)>=0&&(i[i.t++]=1,i.subTo(m,i)),r.ONE.dlShiftTo(c,m),m.subTo(o,o);o.t<c;)o[o.t++]=0;for(;--y>=0;){var b=i[--v]==f?this.DM:Math.floor(i[v]*p+(i[v-1]+d)*g);if((i[v]+=o.am(0,b,i,y,0,c))<b)for(o.dlShiftTo(y,m),i.subTo(m,i);i[v]<--b;)i.subTo(m,i)}null!=e&&(i.drShiftTo(c,e),h!=a&&r.ZERO.subTo(e,e)),i.t=c,i.clamp(),u>0&&i.rShiftTo(u,i),h<0&&r.ZERO.subTo(i,i)}}},r.prototype.invDigit=function(){if(this.t<1)return 0;var t=this[0];if(!(1&t))return 0;var e=3&t;return(e=(e=(e=(e=e*(2-(15&t)*e)&15)*(2-(255&t)*e)&255)*(2-((65535&t)*e&65535))&65535)*(2-t*e%this.DV)%this.DV)>0?this.DV-e:-e},r.prototype.isEven=function(){return 0==(this.t>0?1&this[0]:this.s)},r.prototype.exp=function(t,e){if(t>4294967295||t<1)return r.ONE;var i=N(),n=N(),s=e.convert(this),o=F(t)-1;for(s.copyTo(i);--o>=0;)if(e.sqrTo(i,n),(t&1<<o)>0)e.mulTo(n,s,i);else{var h=i;i=n,n=h}return e.revert(i)},r.prototype.chunkSize=function(t){return Math.floor(Math.LN2*this.DB/Math.log(t))},r.prototype.toRadix=function(t){if(null==t&&(t=10),0==this.signum()||t<2||t>36)return\"0\";var e=this.chunkSize(t),r=Math.pow(t,e),i=H(r),n=N(),s=N(),o=\"\";for(this.divRemTo(i,n,s);n.signum()>0;)o=(r+s.intValue()).toString(t).substring(1)+o,n.divRemTo(i,n,s);return s.intValue().toString(t)+o},r.prototype.fromRadix=function(t,e){this.fromInt(0),null==e&&(e=10);for(var i=this.chunkSize(e),n=Math.pow(e,i),s=!1,o=0,h=0,a=0;a<t.length;++a){var u=C(t,a);u<0?\"-\"==t.charAt(a)&&0==this.signum()&&(s=!0):(h=e*h+u,++o>=i&&(this.dMultiply(n),this.dAddOffset(h,0),o=0,h=0))}o>0&&(this.dMultiply(Math.pow(e,o)),this.dAddOffset(h,0)),s&&r.ZERO.subTo(this,this)},r.prototype.fromNumber=function(t,e,i){if(\"number\"==typeof e)if(t<2)this.fromInt(1);else for(this.fromNumber(t,i),this.testBit(t-1)||this.bitwiseTo(r.ONE.shiftLeft(t-1),n,this),this.isEven()&&this.dAddOffset(1,0);!this.isProbablePrime(e);)this.dAddOffset(2,0),this.bitLength()>t&&this.subTo(r.ONE.shiftLeft(t-1),this);else{var s=[],o=7&t;s.length=1+(t>>3),e.nextBytes(s),o>0?s[0]&=(1<<o)-1:s[0]=0,this.fromString(s,256)}},r.prototype.bitwiseTo=function(t,e,r){var i,n,s=Math.min(t.t,this.t);for(i=0;i<s;++i)r[i]=e(this[i],t[i]);if(t.t<this.t){for(n=t.s&this.DM,i=s;i<this.t;++i)r[i]=e(this[i],n);r.t=this.t}else{for(n=this.s&this.DM,i=s;i<t.t;++i)r[i]=e(n,t[i]);r.t=t.t}r.s=e(this.s,t.s),r.clamp()},r.prototype.changeBit=function(t,e){var i=r.ONE.shiftLeft(t);return this.bitwiseTo(i,e,i),i},r.prototype.addTo=function(t,e){for(var r=0,i=0,n=Math.min(t.t,this.t);r<n;)i+=this[r]+t[r],e[r++]=i&this.DM,i>>=this.DB;if(t.t<this.t){for(i+=t.s;r<this.t;)i+=this[r],e[r++]=i&this.DM,i>>=this.DB;i+=this.s}else{for(i+=this.s;r<t.t;)i+=t[r],e[r++]=i&this.DM,i>>=this.DB;i+=t.s}e.s=i<0?-1:0,i>0?e[r++]=i:i<-1&&(e[r++]=this.DV+i),e.t=r,e.clamp()},r.prototype.dMultiply=function(t){this[this.t]=this.am(0,t-1,this,0,0,this.t),++this.t,this.clamp()},r.prototype.dAddOffset=function(t,e){if(0!=t){for(;this.t<=e;)this[this.t++]=0;for(this[e]+=t;this[e]>=this.DV;)this[e]-=this.DV,++e>=this.t&&(this[this.t++]=0),++this[e]}},r.prototype.multiplyLowerTo=function(t,e,r){var i=Math.min(this.t+t.t,e);for(r.s=0,r.t=i;i>0;)r[--i]=0;for(var n=r.t-this.t;i<n;++i)r[i+this.t]=this.am(0,t[i],r,i,0,this.t);for(n=Math.min(t.t,e);i<n;++i)this.am(0,t[i],r,i,0,e-i);r.clamp()},r.prototype.multiplyUpperTo=function(t,e,r){--e;var i=r.t=this.t+t.t-e;for(r.s=0;--i>=0;)r[i]=0;for(i=Math.max(e-this.t,0);i<t.t;++i)r[this.t+i-e]=this.am(e-i,t[i],r,0,0,this.t+i-e);r.clamp(),r.drShiftTo(1,r)},r.prototype.modInt=function(t){if(t<=0)return 0;var e=this.DV%t,r=this.s<0?t-1:0;if(this.t>0)if(0==e)r=this[0]%t;else for(var i=this.t-1;i>=0;--i)r=(e*r+this[i])%t;return r},r.prototype.millerRabin=function(t){var e=this.subtract(r.ONE),i=e.getLowestSetBit();if(i<=0)return!1;var n=e.shiftRight(i);(t=t+1>>1)>x.length&&(t=x.length);for(var s=N(),o=0;o<t;++o){s.fromInt(x[Math.floor(Math.random()*x.length)]);var h=s.modPow(n,this);if(0!=h.compareTo(r.ONE)&&0!=h.compareTo(e)){for(var a=1;a++<i&&0!=h.compareTo(e);)if(0==(h=h.modPowInt(2,this)).compareTo(r.ONE))return!1;if(0!=h.compareTo(e))return!1}}return!0},r.prototype.square=function(){var t=N();return this.squareTo(t),t},r.prototype.gcda=function(t,e){var r=this.s<0?this.negate():this.clone(),i=t.s<0?t.negate():t.clone();if(r.compareTo(i)<0){var n=r;r=i,i=n}var s=r.getLowestSetBit(),o=i.getLowestSetBit();if(o<0)e(r);else{s<o&&(o=s),o>0&&(r.rShiftTo(o,r),i.rShiftTo(o,i));var h=function(){(s=r.getLowestSetBit())>0&&r.rShiftTo(s,r),(s=i.getLowestSetBit())>0&&i.rShiftTo(s,i),r.compareTo(i)>=0?(r.subTo(i,r),r.rShiftTo(1,r)):(i.subTo(r,i),i.rShiftTo(1,i)),r.signum()>0?setTimeout(h,0):(o>0&&i.lShiftTo(o,i),setTimeout(function(){e(i)},0))};setTimeout(h,10)}},r.prototype.fromNumberAsync=function(t,e,i,s){if(\"number\"==typeof e)if(t<2)this.fromInt(1);else{this.fromNumber(t,i),this.testBit(t-1)||this.bitwiseTo(r.ONE.shiftLeft(t-1),n,this),this.isEven()&&this.dAddOffset(1,0);var o=this,h=function(){o.dAddOffset(2,0),o.bitLength()>t&&o.subTo(r.ONE.shiftLeft(t-1),o),o.isProbablePrime(e)?setTimeout(function(){s()},0):setTimeout(h,0)};setTimeout(h,0)}else{var a=[],u=7&t;a.length=1+(t>>3),e.nextBytes(a),u>0?a[0]&=(1<<u)-1:a[0]=0,this.fromString(a,256)}},r}(),B=function(){function t(){}return t.prototype.convert=function(t){return t},t.prototype.revert=function(t){return t},t.prototype.mulTo=function(t,e,r){t.multiplyTo(e,r)},t.prototype.sqrTo=function(t,e){t.squareTo(e)},t}(),O=function(){function t(t){this.m=t}return t.prototype.convert=function(t){return t.s<0||t.compareTo(this.m)>=0?t.mod(this.m):t},t.prototype.revert=function(t){return t},t.prototype.reduce=function(t){t.divRemTo(this.m,null,t)},t.prototype.mulTo=function(t,e,r){t.multiplyTo(e,r),this.reduce(r)},t.prototype.sqrTo=function(t,e){t.squareTo(e),this.reduce(e)},t}(),V=function(){function t(t){this.m=t,this.mp=t.invDigit(),this.mpl=32767&this.mp,this.mph=this.mp>>15,this.um=(1<<t.DB-15)-1,this.mt2=2*t.t}return t.prototype.convert=function(t){var e=N();return t.abs().dlShiftTo(this.m.t,e),e.divRemTo(this.m,null,e),t.s<0&&e.compareTo(A.ZERO)>0&&this.m.subTo(e,e),e},t.prototype.revert=function(t){var e=N();return t.copyTo(e),this.reduce(e),e},t.prototype.reduce=function(t){for(;t.t<=this.mt2;)t[t.t++]=0;for(var e=0;e<this.m.t;++e){var r=32767&t[e],i=r*this.mpl+((r*this.mph+(t[e]>>15)*this.mpl&this.um)<<15)&t.DM;for(t[r=e+this.m.t]+=this.m.am(0,i,t,e,0,this.m.t);t[r]>=t.DV;)t[r]-=t.DV,t[++r]++}t.clamp(),t.drShiftTo(this.m.t,t),t.compareTo(this.m)>=0&&t.subTo(this.m,t)},t.prototype.mulTo=function(t,e,r){t.multiplyTo(e,r),this.reduce(r)},t.prototype.sqrTo=function(t,e){t.squareTo(e),this.reduce(e)},t}(),I=function(){function t(t){this.m=t,this.r2=N(),this.q3=N(),A.ONE.dlShiftTo(2*t.t,this.r2),this.mu=this.r2.divide(t)}return t.prototype.convert=function(t){if(t.s<0||t.t>2*this.m.t)return t.mod(this.m);if(t.compareTo(this.m)<0)return t;var e=N();return t.copyTo(e),this.reduce(e),e},t.prototype.revert=function(t){return t},t.prototype.reduce=function(t){for(t.drShiftTo(this.m.t-1,this.r2),t.t>this.m.t+1&&(t.t=this.m.t+1,t.clamp()),this.mu.multiplyUpperTo(this.r2,this.m.t+1,this.q3),this.m.multiplyLowerTo(this.q3,this.m.t+1,this.r2);t.compareTo(this.r2)<0;)t.dAddOffset(1,this.m.t+1);for(t.subTo(this.r2,t);t.compareTo(this.m)>=0;)t.subTo(this.m,t)},t.prototype.mulTo=function(t,e,r){t.multiplyTo(e,r),this.reduce(r)},t.prototype.sqrTo=function(t,e){t.squareTo(e),this.reduce(e)},t}();function N(){return new A(null)}function P(t,e){return new A(t,e)}var M=\"undefined\"!=typeof navigator;M&&\"Microsoft Internet Explorer\"==navigator.appName?(A.prototype.am=function(t,e,r,i,n,s){for(var o=32767&e,h=e>>15;--s>=0;){var a=32767&this[t],u=this[t++]>>15,c=h*a+u*o;n=((a=o*a+((32767&c)<<15)+r[i]+(1073741823&n))>>>30)+(c>>>15)+h*u+(n>>>30),r[i++]=1073741823&a}return n},S=30):M&&\"Netscape\"!=navigator.appName?(A.prototype.am=function(t,e,r,i,n,s){for(;--s>=0;){var o=e*this[t++]+r[i]+n;n=Math.floor(o/67108864),r[i++]=67108863&o}return n},S=26):(A.prototype.am=function(t,e,r,i,n,s){for(var o=16383&e,h=e>>14;--s>=0;){var a=16383&this[t],u=this[t++]>>14,c=h*a+u*o;n=((a=o*a+((16383&c)<<14)+r[i]+n)>>28)+(c>>14)+h*u,r[i++]=268435455&a}return n},S=28),A.prototype.DB=S,A.prototype.DM=(1<<S)-1,A.prototype.DV=1<<S;A.prototype.FV=Math.pow(2,52),A.prototype.F1=52-S,A.prototype.F2=2*S-52;var L,j,q=[];for(L=\"0\".charCodeAt(0),j=0;j<=9;++j)q[L++]=j;for(L=\"a\".charCodeAt(0),j=10;j<36;++j)q[L++]=j;for(L=\"A\".charCodeAt(0),j=10;j<36;++j)q[L++]=j;function C(t,e){var r=q[t.charCodeAt(e)];return null==r?-1:r}function H(t){var e=N();return e.fromInt(t),e}function F(t){var e,r=1;return 0!=(e=t>>>16)&&(t=e,r+=16),0!=(e=t>>8)&&(t=e,r+=8),0!=(e=t>>4)&&(t=e,r+=4),0!=(e=t>>2)&&(t=e,r+=2),0!=(e=t>>1)&&(t=e,r+=1),r}A.ZERO=H(0),A.ONE=H(1);var K=function(){function t(){this.i=0,this.j=0,this.S=[]}return t.prototype.init=function(t){var e,r,i;for(e=0;e<256;++e)this.S[e]=e;for(r=0,e=0;e<256;++e)r=r+this.S[e]+t[e%t.length]&255,i=this.S[e],this.S[e]=this.S[r],this.S[r]=i;this.i=0,this.j=0},t.prototype.next=function(){var t;return this.i=this.i+1&255,this.j=this.j+this.S[this.i]&255,t=this.S[this.i],this.S[this.i]=this.S[this.j],this.S[this.j]=t,this.S[t+this.S[this.i]&255]},t}();var U,k,_=null;if(null==_){_=[],k=0;var z=void 0;if(\"undefined\"!=typeof window&&self.crypto&&self.crypto.getRandomValues){var Z=new Uint32Array(256);for(self.crypto.getRandomValues(Z),z=0;z<Z.length;++z)_[k++]=255&Z[z]}var G=0,$=function(t){if((G=G||0)>=256||k>=256)self.removeEventListener?self.removeEventListener(\"mousemove\",$,!1):self.detachEvent&&self.detachEvent(\"onmousemove\",$);else try{var e=t.x+t.y;_[k++]=255&e,G+=1}catch(t){}};\"undefined\"!=typeof window&&(self.addEventListener?self.addEventListener(\"mousemove\",$,!1):self.attachEvent&&self.attachEvent(\"onmousemove\",$))}function Y(){if(null==U){for(U=new K;k<256;){var t=Math.floor(65536*Math.random());_[k++]=255&t}for(U.init(_),k=0;k<_.length;++k)_[k]=0;k=0}return U.next()}var J=function(){function t(){}return t.prototype.nextBytes=function(t){for(var e=0;e<t.length;++e)t[e]=Y()},t}();function X(t){return function(t){for(var e=\"\",r=0;r<32*t.length;r+=8)e+=String.fromCharCode(t[r>>5]>>>24-r%32&255);return e}(function(t,e){var r,i,n,s,o,h,a,u,c,f,l,p,g=new Array(1779033703,-1150833019,1013904242,-1521486534,1359893119,-1694144372,528734635,1541459225),d=new Array(64);for(t[e>>5]|=128<<24-e%32,t[15+(e+64>>9<<4)]=e,c=0;c<t.length;c+=16){for(r=g[0],i=g[1],n=g[2],s=g[3],o=g[4],h=g[5],a=g[6],u=g[7],f=0;f<64;f++)d[f]=f<16?t[f+c]:at(at(at(ot(d[f-2]),d[f-7]),st(d[f-15])),d[f-16]),l=at(at(at(at(u,nt(o)),et(o,h,a)),ht[f]),d[f]),p=at(it(r),rt(r,i,n)),u=a,a=h,h=o,o=at(s,l),s=n,n=i,i=r,r=at(l,p);g[0]=at(r,g[0]),g[1]=at(i,g[1]),g[2]=at(n,g[2]),g[3]=at(s,g[3]),g[4]=at(o,g[4]),g[5]=at(h,g[5]),g[6]=at(a,g[6]),g[7]=at(u,g[7])}return g}(function(t){for(var e=Array(t.length>>2),r=0;r<e.length;r++)e[r]=0;for(r=0;r<8*t.length;r+=8)e[r>>5]|=(255&t.charCodeAt(r/8))<<24-r%32;return e}(t),8*t.length))}function Q(t){for(var e=\"0123456789abcdef\",r=\"\",i=0;i<t.length;i++){var n=t.charCodeAt(i);r+=e.charAt(n>>>4&15)+e.charAt(15&n)}return r}function W(t,e){return t>>>e|t<<32-e}function tt(t,e){return t>>>e}function et(t,e,r){return t&e^~t&r}function rt(t,e,r){return t&e^t&r^e&r}function it(t){return W(t,2)^W(t,13)^W(t,22)}function nt(t){return W(t,6)^W(t,11)^W(t,25)}function st(t){return W(t,7)^W(t,18)^tt(t,3)}function ot(t){return W(t,17)^W(t,19)^tt(t,10)}var ht=new Array(1116352408,1899447441,-1245643825,-373957723,961987163,1508970993,-1841331548,-1424204075,-670586216,310598401,607225278,1426881987,1925078388,-2132889090,-1680079193,-1046744716,-459576895,-272742522,264347078,604807628,770255983,1249150122,1555081692,1996064986,-1740746414,-1473132947,-1341970488,-1084653625,-958395405,-710438585,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,-2117940946,-1838011259,-1564481375,-1474664885,-1035236496,-949202525,-778901479,-694614492,-200395387,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,-2067236844,-1933114872,-1866530822,-1538233109,-1090935817,-965641998);function at(t,e){var r=(65535&t)+(65535&e);return(t>>16)+(e>>16)+(r>>16)<<16|65535&r}function ut(t,e){if(e<t.length+11)return console.error(\"Message too long for RSA\"),null;for(var r=[],i=t.length-1;i>=0&&e>0;){var n=t.charCodeAt(i--);n<128?r[--e]=n:n>127&&n<2048?(r[--e]=63&n|128,r[--e]=n>>6|192):(r[--e]=63&n|128,r[--e]=n>>6&63|128,r[--e]=n>>12|224)}r[--e]=0;for(var s=new J,o=[];e>2;){for(o[0]=0;0==o[0];)s.nextBytes(o);r[--e]=o[0]}return r[--e]=2,r[--e]=0,new A(r)}function ct(t,e,r){for(var i=\"\",n=0;i.length<e;)i+=r(String.fromCharCode.apply(String,t.concat([(4278190080&n)>>24,(16711680&n)>>16,(65280&n)>>8,255&n]))),n+=1;return i}function ft(t,e){var r=X;if(t.length+64+2>e)throw\"Message too long for RSA\";var i,n=\"\";for(i=0;i<e-t.length-64-2;i+=1)n+=\"\\0\";var s=r(\"\")+n+\"\u0001\"+t,o=new Array(32);(new J).nextBytes(o);var h=ct(o,s.length,r),a=[];for(i=0;i<s.length;i+=1)a[i]=s.charCodeAt(i)^h.charCodeAt(i);var u=ct(a,o.length,r),c=[0];for(i=0;i<o.length;i+=1)c[i+1]=o[i]^u.charCodeAt(i);return new A(c.concat(a))}var lt=function(){function t(){this.n=null,this.e=0,this.d=null,this.p=null,this.q=null,this.dmp1=null,this.dmq1=null,this.coeff=null}return t.prototype.doPublic=function(t){return t.modPowInt(this.e,this.n)},t.prototype.doPrivate=function(t){if(null==this.p||null==this.q)return t.modPow(this.d,this.n);for(var e=t.mod(this.p).modPow(this.dmp1,this.p),r=t.mod(this.q).modPow(this.dmq1,this.q);e.compareTo(r)<0;)e=e.add(this.p);return e.subtract(r).multiply(this.coeff).mod(this.p).multiply(this.q).add(r)},t.prototype.setPublic=function(t,e){null!=t&&null!=e&&t.length>0&&e.length>0?(this.n=P(t,16),this.e=parseInt(e,16)):console.error(\"Invalid RSA public key\")},t.prototype.encrypt=function(t,e){void 0===e&&(e=ut);var r=this.n.bitLength()+7>>3,i=e(t,r);if(null==i)return null;var n=this.doPublic(i);if(null==n)return null;for(var s=n.toString(16),o=s.length,h=0;h<2*r-o;h++)s=\"0\"+s;return s},t.prototype.setPrivate=function(t,e,r){null!=t&&null!=e&&t.length>0&&e.length>0?(this.n=P(t,16),this.e=parseInt(e,16),this.d=P(r,16)):console.error(\"Invalid RSA private key\")},t.prototype.setPrivateEx=function(t,e,r,i,n,s,o,h){null!=t&&null!=e&&t.length>0&&e.length>0?(this.n=P(t,16),this.e=parseInt(e,16),this.d=P(r,16),this.p=P(i,16),this.q=P(n,16),this.dmp1=P(s,16),this.dmq1=P(o,16),this.coeff=P(h,16)):console.error(\"Invalid RSA private key\")},t.prototype.generate=function(t,e){var r=new J,i=t>>1;this.e=parseInt(e,16);for(var n=new A(e,16);;){for(;this.p=new A(t-i,1,r),0!=this.p.subtract(A.ONE).gcd(n).compareTo(A.ONE)||!this.p.isProbablePrime(10););for(;this.q=new A(i,1,r),0!=this.q.subtract(A.ONE).gcd(n).compareTo(A.ONE)||!this.q.isProbablePrime(10););if(this.p.compareTo(this.q)<=0){var s=this.p;this.p=this.q,this.q=s}var o=this.p.subtract(A.ONE),h=this.q.subtract(A.ONE),a=o.multiply(h);if(0==a.gcd(n).compareTo(A.ONE)){this.n=this.p.multiply(this.q),this.d=n.modInverse(a),this.dmp1=this.d.mod(o),this.dmq1=this.d.mod(h),this.coeff=this.q.modInverse(this.p);break}}},t.prototype.decrypt=function(t){var e=P(t,16),r=this.doPrivate(e);return null==r?null:function(t,e){var r=t.toByteArray(),i=0;for(;i<r.length&&0==r[i];)++i;if(r.length-i!=e-1||2!=r[i])return null;++i;for(;0!=r[i];)if(++i>=r.length)return null;var n=\"\";for(;++i<r.length;){var s=255&r[i];s<128?n+=String.fromCharCode(s):s>191&&s<224?(n+=String.fromCharCode((31&s)<<6|63&r[i+1]),++i):(n+=String.fromCharCode((15&s)<<12|(63&r[i+1])<<6|63&r[i+2]),i+=2)}return n}(r,this.n.bitLength()+7>>3)},t.prototype.generateAsync=function(t,e,r){var i=new J,n=t>>1;this.e=parseInt(e,16);var s=new A(e,16),o=this,h=function(){var e=function(){if(o.p.compareTo(o.q)<=0){var t=o.p;o.p=o.q,o.q=t}var e=o.p.subtract(A.ONE),i=o.q.subtract(A.ONE),n=e.multiply(i);0==n.gcd(s).compareTo(A.ONE)?(o.n=o.p.multiply(o.q),o.d=s.modInverse(n),o.dmp1=o.d.mod(e),o.dmq1=o.d.mod(i),o.coeff=o.q.modInverse(o.p),setTimeout(function(){r()},0)):setTimeout(h,0)},a=function(){o.q=N(),o.q.fromNumberAsync(n,1,i,function(){o.q.subtract(A.ONE).gcda(s,function(t){0==t.compareTo(A.ONE)&&o.q.isProbablePrime(10)?setTimeout(e,0):setTimeout(a,0)})})},u=function(){o.p=N(),o.p.fromNumberAsync(t-n,1,i,function(){o.p.subtract(A.ONE).gcda(s,function(t){0==t.compareTo(A.ONE)&&o.p.isProbablePrime(10)?setTimeout(a,0):setTimeout(u,0)})})};setTimeout(u,0)};setTimeout(h,0)},t.prototype.sign=function(t,e,r){var i=(pt[r]||\"\")+e(t).toString(),n=this.n.bitLength()/4,s=function(t,e){if(e<t.length+22)return console.error(\"Message too long for RSA\"),null;for(var r=e-t.length-6,i=\"\",n=0;n<r;n+=2)i+=\"ff\";return P(\"0001\"+i+\"00\"+t,16)}(i,n);if(null==s)return null;var o=this.doPrivate(s);if(null==o)return null;for(var h=o.toString(16),a=h.length,u=0;u<n-a;u++)h=\"0\"+h;return h},t.prototype.verify=function(t,e,r){var i=P(e,16),n=this.doPublic(i);return null==n?null:function(t){for(var e in pt)if(pt.hasOwnProperty(e)){var r=pt[e],i=r.length;if(t.substring(0,i)==r)return t.substring(i)}return t}(n.toString(16).replace(/^1f+00/,\"\"))==r(t).toString()},t}();var pt={md2:\"3020300c06082a864886f70d020205000410\",md5:\"3020300c06082a864886f70d020505000410\",sha1:\"3021300906052b0e03021a05000414\",sha224:\"302d300d06096086480165030402040500041c\",sha256:\"3031300d060960864801650304020105000420\",sha384:\"3041300d060960864801650304020205000430\",sha512:\"3051300d060960864801650304020305000440\",ripemd160:\"3021300906052b2403020105000414\"};function gt(t,e,r){if(!e||!t)throw new Error(\"extend failed, please check that all dependencies are included.\");var i=function(){};if(i.prototype=e.prototype,t.prototype=new i,t.prototype.constructor=t,t.superclass=e.prototype,e.prototype.constructor==Object.prototype.constructor&&(e.prototype.constructor=e),r){var n;for(n in r)t.prototype[n]=r[n];var s=function(){},o=[\"toString\",\"valueOf\"];try{/MSIE/.test(navigator.userAgent)&&(s=function(t,e){for(n=0;n<o.length;n+=1){var r=o[n],i=e[r];\"function\"==typeof i&&i!=Object.prototype[r]&&(t[r]=i)}})}catch(t){}s(t.prototype,r)}}var dt={};void 0!==dt.asn1&&dt.asn1||(dt.asn1={}),dt.asn1.ASN1Util=new function(){this.integerToByteHex=function(t){var e=t.toString(16);return e.length%2==1&&(e=\"0\"+e),e},this.bigIntToMinTwosComplementsHex=function(t){var e=t.toString(16);if(\"-\"!=e.substring(0,1))e.length%2==1?e=\"0\"+e:e.match(/^[0-7]/)||(e=\"00\"+e);else{var r=e.substring(1).length;r%2==1?r+=1:e.match(/^[0-7]/)||(r+=2);for(var i=\"\",n=0;n<r;n++)i+=\"f\";e=new A(i,16).xor(t).add(A.ONE).toString(16).replace(/^-/,\"\")}return e},this.getPEMStringFromHex=function(t,e){return hextopem(t,e)},this.newObject=function(t){var e=dt.asn1,r=e.DERBoolean,i=e.DERInteger,n=e.DERBitString,s=e.DEROctetString,o=e.DERNull,h=e.DERObjectIdentifier,a=e.DEREnumerated,u=e.DERUTF8String,c=e.DERNumericString,f=e.DERPrintableString,l=e.DERTeletexString,p=e.DERIA5String,g=e.DERUTCTime,d=e.DERGeneralizedTime,v=e.DERSequence,y=e.DERSet,m=e.DERTaggedObject,b=e.ASN1Util.newObject,T=Object.keys(t);if(1!=T.length)throw\"key of param shall be only one.\";var S=T[0];if(-1==\":bool:int:bitstr:octstr:null:oid:enum:utf8str:numstr:prnstr:telstr:ia5str:utctime:gentime:seq:set:tag:\".indexOf(\":\"+S+\":\"))throw\"undefined key: \"+S;if(\"bool\"==S)return new r(t[S]);if(\"int\"==S)return new i(t[S]);if(\"bitstr\"==S)return new n(t[S]);if(\"octstr\"==S)return new s(t[S]);if(\"null\"==S)return new o(t[S]);if(\"oid\"==S)return new h(t[S]);if(\"enum\"==S)return new a(t[S]);if(\"utf8str\"==S)return new u(t[S]);if(\"numstr\"==S)return new c(t[S]);if(\"prnstr\"==S)return new f(t[S]);if(\"telstr\"==S)return new l(t[S]);if(\"ia5str\"==S)return new p(t[S]);if(\"utctime\"==S)return new g(t[S]);if(\"gentime\"==S)return new d(t[S]);if(\"seq\"==S){for(var E=t[S],w=[],D=0;D<E.length;D++){var x=b(E[D]);w.push(x)}return new v({array:w})}if(\"set\"==S){for(E=t[S],w=[],D=0;D<E.length;D++){x=b(E[D]);w.push(x)}return new y({array:w})}if(\"tag\"==S){var R=t[S];if(\"[object Array]\"===Object.prototype.toString.call(R)&&3==R.length){var A=b(R[2]);return new m({tag:R[0],explicit:R[1],obj:A})}var B={};if(void 0!==R.explicit&&(B.explicit=R.explicit),void 0!==R.tag&&(B.tag=R.tag),void 0===R.obj)throw\"obj shall be specified for 'tag'.\";return B.obj=b(R.obj),new m(B)}},this.jsonToASN1HEX=function(t){return this.newObject(t).getEncodedHex()}},dt.asn1.ASN1Util.oidHexToInt=function(t){for(var e=\"\",r=parseInt(t.substring(0,2),16),i=(e=Math.floor(r/40)+\".\"+r%40,\"\"),n=2;n<t.length;n+=2){var s=(\"00000000\"+parseInt(t.substring(n,n+2),16).toString(2)).slice(-8);if(i+=s.substring(1,8),\"0\"==s.substring(0,1))e=e+\".\"+new A(i,2).toString(10),i=\"\"}return e},dt.asn1.ASN1Util.oidIntToHex=function(t){var e=function(t){var e=t.toString(16);return 1==e.length&&(e=\"0\"+e),e},r=function(t){var r=\"\",i=new A(t,10).toString(2),n=7-i.length%7;7==n&&(n=0);for(var s=\"\",o=0;o<n;o++)s+=\"0\";i=s+i;for(o=0;o<i.length-1;o+=7){var h=i.substring(o,o+7);o!=i.length-7&&(h=\"1\"+h),r+=e(parseInt(h,2))}return r};if(!t.match(/^[0-9.]+$/))throw\"malformed oid string: \"+t;var i=\"\",n=t.split(\".\"),s=40*parseInt(n[0])+parseInt(n[1]);i+=e(s),n.splice(0,2);for(var o=0;o<n.length;o++)i+=r(n[o]);return i},dt.asn1.ASN1Object=function(){this.getLengthHexFromValue=function(){if(void 0===this.hV||null==this.hV)throw\"this.hV is null or undefined.\";if(this.hV.length%2==1)throw\"value hex must be even length: n=0,v=\"+this.hV;var t=this.hV.length/2,e=t.toString(16);if(e.length%2==1&&(e=\"0\"+e),t<128)return e;var r=e.length/2;if(r>15)throw\"ASN.1 length too long to represent by 8x: n = \"+t.toString(16);return(128+r).toString(16)+e},this.getEncodedHex=function(){return(null==this.hTLV||this.isModified)&&(this.hV=this.getFreshValueHex(),this.hL=this.getLengthHexFromValue(),this.hTLV=this.hT+this.hL+this.hV,this.isModified=!1),this.hTLV},this.getValueHex=function(){return this.getEncodedHex(),this.hV},this.getFreshValueHex=function(){return\"\"}},dt.asn1.DERAbstractString=function(t){dt.asn1.DERAbstractString.superclass.constructor.call(this);this.getString=function(){return this.s},this.setString=function(t){this.hTLV=null,this.isModified=!0,this.s=t,this.hV=stohex(this.s)},this.setStringHex=function(t){this.hTLV=null,this.isModified=!0,this.s=null,this.hV=t},this.getFreshValueHex=function(){return this.hV},void 0!==t&&(\"string\"==typeof t?this.setString(t):void 0!==t.str?this.setString(t.str):void 0!==t.hex&&this.setStringHex(t.hex))},gt(dt.asn1.DERAbstractString,dt.asn1.ASN1Object),dt.asn1.DERAbstractTime=function(t){dt.asn1.DERAbstractTime.superclass.constructor.call(this);this.localDateToUTC=function(t){return utc=t.getTime()+6e4*t.getTimezoneOffset(),new Date(utc)},this.formatDate=function(t,e,r){var i=this.zeroPadding,n=this.localDateToUTC(t),s=String(n.getFullYear());\"utc\"==e&&(s=s.substring(2,4));var o=s+i(String(n.getMonth()+1),2)+i(String(n.getDate()),2)+i(String(n.getHours()),2)+i(String(n.getMinutes()),2)+i(String(n.getSeconds()),2);if(!0===r){var h=n.getMilliseconds();if(0!=h){var a=i(String(h),3);o=o+\".\"+(a=a.replace(/[0]+$/,\"\"))}}return o+\"Z\"},this.zeroPadding=function(t,e){return t.length>=e?t:new Array(e-t.length+1).join(\"0\")+t},this.getString=function(){return this.s},this.setString=function(t){this.hTLV=null,this.isModified=!0,this.s=t,this.hV=stohex(t)},this.setByDateValue=function(t,e,r,i,n,s){var o=new Date(Date.UTC(t,e-1,r,i,n,s,0));this.setByDate(o)},this.getFreshValueHex=function(){return this.hV}},gt(dt.asn1.DERAbstractTime,dt.asn1.ASN1Object),dt.asn1.DERAbstractStructured=function(t){dt.asn1.DERAbstractString.superclass.constructor.call(this);this.setByASN1ObjectArray=function(t){this.hTLV=null,this.isModified=!0,this.asn1Array=t},this.appendASN1Object=function(t){this.hTLV=null,this.isModified=!0,this.asn1Array.push(t)},this.asn1Array=new Array,void 0!==t&&void 0!==t.array&&(this.asn1Array=t.array)},gt(dt.asn1.DERAbstractStructured,dt.asn1.ASN1Object),dt.asn1.DERBoolean=function(){dt.asn1.DERBoolean.superclass.constructor.call(this),this.hT=\"01\",this.hTLV=\"0101ff\"},gt(dt.asn1.DERBoolean,dt.asn1.ASN1Object),dt.asn1.DERInteger=function(t){dt.asn1.DERInteger.superclass.constructor.call(this),this.hT=\"02\",this.setByBigInteger=function(t){this.hTLV=null,this.isModified=!0,this.hV=dt.asn1.ASN1Util.bigIntToMinTwosComplementsHex(t)},this.setByInteger=function(t){var e=new A(String(t),10);this.setByBigInteger(e)},this.setValueHex=function(t){this.hV=t},this.getFreshValueHex=function(){return this.hV},void 0!==t&&(void 0!==t.bigint?this.setByBigInteger(t.bigint):void 0!==t.int?this.setByInteger(t.int):\"number\"==typeof t?this.setByInteger(t):void 0!==t.hex&&this.setValueHex(t.hex))},gt(dt.asn1.DERInteger,dt.asn1.ASN1Object),dt.asn1.DERBitString=function(t){if(void 0!==t&&void 0!==t.obj){var e=dt.asn1.ASN1Util.newObject(t.obj);t.hex=\"00\"+e.getEncodedHex()}dt.asn1.DERBitString.superclass.constructor.call(this),this.hT=\"03\",this.setHexValueIncludingUnusedBits=function(t){this.hTLV=null,this.isModified=!0,this.hV=t},this.setUnusedBitsAndHexValue=function(t,e){if(t<0||7<t)throw\"unused bits shall be from 0 to 7: u = \"+t;var r=\"0\"+t;this.hTLV=null,this.isModified=!0,this.hV=r+e},this.setByBinaryString=function(t){var e=8-(t=t.replace(/0+$/,\"\")).length%8;8==e&&(e=0);for(var r=0;r<=e;r++)t+=\"0\";var i=\"\";for(r=0;r<t.length-1;r+=8){var n=t.substring(r,r+8),s=parseInt(n,2).toString(16);1==s.length&&(s=\"0\"+s),i+=s}this.hTLV=null,this.isModified=!0,this.hV=\"0\"+e+i},this.setByBooleanArray=function(t){for(var e=\"\",r=0;r<t.length;r++)1==t[r]?e+=\"1\":e+=\"0\";this.setByBinaryString(e)},this.newFalseArray=function(t){for(var e=new Array(t),r=0;r<t;r++)e[r]=!1;return e},this.getFreshValueHex=function(){return this.hV},void 0!==t&&(\"string\"==typeof t&&t.toLowerCase().match(/^[0-9a-f]+$/)?this.setHexValueIncludingUnusedBits(t):void 0!==t.hex?this.setHexValueIncludingUnusedBits(t.hex):void 0!==t.bin?this.setByBinaryString(t.bin):void 0!==t.array&&this.setByBooleanArray(t.array))},gt(dt.asn1.DERBitString,dt.asn1.ASN1Object),dt.asn1.DEROctetString=function(t){if(void 0!==t&&void 0!==t.obj){var e=dt.asn1.ASN1Util.newObject(t.obj);t.hex=e.getEncodedHex()}dt.asn1.DEROctetString.superclass.constructor.call(this,t),this.hT=\"04\"},gt(dt.asn1.DEROctetString,dt.asn1.DERAbstractString),dt.asn1.DERNull=function(){dt.asn1.DERNull.superclass.constructor.call(this),this.hT=\"05\",this.hTLV=\"0500\"},gt(dt.asn1.DERNull,dt.asn1.ASN1Object),dt.asn1.DERObjectIdentifier=function(t){var e=function(t){var e=t.toString(16);return 1==e.length&&(e=\"0\"+e),e},r=function(t){var r=\"\",i=new A(t,10).toString(2),n=7-i.length%7;7==n&&(n=0);for(var s=\"\",o=0;o<n;o++)s+=\"0\";i=s+i;for(o=0;o<i.length-1;o+=7){var h=i.substring(o,o+7);o!=i.length-7&&(h=\"1\"+h),r+=e(parseInt(h,2))}return r};dt.asn1.DERObjectIdentifier.superclass.constructor.call(this),this.hT=\"06\",this.setValueHex=function(t){this.hTLV=null,this.isModified=!0,this.s=null,this.hV=t},this.setValueOidString=function(t){if(!t.match(/^[0-9.]+$/))throw\"malformed oid string: \"+t;var i=\"\",n=t.split(\".\"),s=40*parseInt(n[0])+parseInt(n[1]);i+=e(s),n.splice(0,2);for(var o=0;o<n.length;o++)i+=r(n[o]);this.hTLV=null,this.isModified=!0,this.s=null,this.hV=i},this.setValueName=function(t){var e=dt.asn1.x509.OID.name2oid(t);if(\"\"===e)throw\"DERObjectIdentifier oidName undefined: \"+t;this.setValueOidString(e)},this.getFreshValueHex=function(){return this.hV},void 0!==t&&(\"string\"==typeof t?t.match(/^[0-2].[0-9.]+$/)?this.setValueOidString(t):this.setValueName(t):void 0!==t.oid?this.setValueOidString(t.oid):void 0!==t.hex?this.setValueHex(t.hex):void 0!==t.name&&this.setValueName(t.name))},gt(dt.asn1.DERObjectIdentifier,dt.asn1.ASN1Object),dt.asn1.DEREnumerated=function(t){dt.asn1.DEREnumerated.superclass.constructor.call(this),this.hT=\"0a\",this.setByBigInteger=function(t){this.hTLV=null,this.isModified=!0,this.hV=dt.asn1.ASN1Util.bigIntToMinTwosComplementsHex(t)},this.setByInteger=function(t){var e=new A(String(t),10);this.setByBigInteger(e)},this.setValueHex=function(t){this.hV=t},this.getFreshValueHex=function(){return this.hV},void 0!==t&&(void 0!==t.int?this.setByInteger(t.int):\"number\"==typeof t?this.setByInteger(t):void 0!==t.hex&&this.setValueHex(t.hex))},gt(dt.asn1.DEREnumerated,dt.asn1.ASN1Object),dt.asn1.DERUTF8String=function(t){dt.asn1.DERUTF8String.superclass.constructor.call(this,t),this.hT=\"0c\"},gt(dt.asn1.DERUTF8String,dt.asn1.DERAbstractString),dt.asn1.DERNumericString=function(t){dt.asn1.DERNumericString.superclass.constructor.call(this,t),this.hT=\"12\"},gt(dt.asn1.DERNumericString,dt.asn1.DERAbstractString),dt.asn1.DERPrintableString=function(t){dt.asn1.DERPrintableString.superclass.constructor.call(this,t),this.hT=\"13\"},gt(dt.asn1.DERPrintableString,dt.asn1.DERAbstractString),dt.asn1.DERTeletexString=function(t){dt.asn1.DERTeletexString.superclass.constructor.call(this,t),this.hT=\"14\"},gt(dt.asn1.DERTeletexString,dt.asn1.DERAbstractString),dt.asn1.DERIA5String=function(t){dt.asn1.DERIA5String.superclass.constructor.call(this,t),this.hT=\"16\"},gt(dt.asn1.DERIA5String,dt.asn1.DERAbstractString),dt.asn1.DERUTCTime=function(t){dt.asn1.DERUTCTime.superclass.constructor.call(this,t),this.hT=\"17\",this.setByDate=function(t){this.hTLV=null,this.isModified=!0,this.date=t,this.s=this.formatDate(this.date,\"utc\"),this.hV=stohex(this.s)},this.getFreshValueHex=function(){return void 0===this.date&&void 0===this.s&&(this.date=new Date,this.s=this.formatDate(this.date,\"utc\"),this.hV=stohex(this.s)),this.hV},void 0!==t&&(void 0!==t.str?this.setString(t.str):\"string\"==typeof t&&t.match(/^[0-9]{12}Z$/)?this.setString(t):void 0!==t.hex?this.setStringHex(t.hex):void 0!==t.date&&this.setByDate(t.date))},gt(dt.asn1.DERUTCTime,dt.asn1.DERAbstractTime),dt.asn1.DERGeneralizedTime=function(t){dt.asn1.DERGeneralizedTime.superclass.constructor.call(this,t),this.hT=\"18\",this.withMillis=!1,this.setByDate=function(t){this.hTLV=null,this.isModified=!0,this.date=t,this.s=this.formatDate(this.date,\"gen\",this.withMillis),this.hV=stohex(this.s)},this.getFreshValueHex=function(){return void 0===this.date&&void 0===this.s&&(this.date=new Date,this.s=this.formatDate(this.date,\"gen\",this.withMillis),this.hV=stohex(this.s)),this.hV},void 0!==t&&(void 0!==t.str?this.setString(t.str):\"string\"==typeof t&&t.match(/^[0-9]{14}Z$/)?this.setString(t):void 0!==t.hex?this.setStringHex(t.hex):void 0!==t.date&&this.setByDate(t.date),!0===t.millis&&(this.withMillis=!0))},gt(dt.asn1.DERGeneralizedTime,dt.asn1.DERAbstractTime),dt.asn1.DERSequence=function(t){dt.asn1.DERSequence.superclass.constructor.call(this,t),this.hT=\"30\",this.getFreshValueHex=function(){for(var t=\"\",e=0;e<this.asn1Array.length;e++){t+=this.asn1Array[e].getEncodedHex()}return this.hV=t,this.hV}},gt(dt.asn1.DERSequence,dt.asn1.DERAbstractStructured),dt.asn1.DERSet=function(t){dt.asn1.DERSet.superclass.constructor.call(this,t),this.hT=\"31\",this.sortFlag=!0,this.getFreshValueHex=function(){for(var t=new Array,e=0;e<this.asn1Array.length;e++){var r=this.asn1Array[e];t.push(r.getEncodedHex())}return 1==this.sortFlag&&t.sort(),this.hV=t.join(\"\"),this.hV},void 0!==t&&void 0!==t.sortflag&&0==t.sortflag&&(this.sortFlag=!1)},gt(dt.asn1.DERSet,dt.asn1.DERAbstractStructured),dt.asn1.DERTaggedObject=function(t){dt.asn1.DERTaggedObject.superclass.constructor.call(this),this.hT=\"a0\",this.hV=\"\",this.isExplicit=!0,this.asn1Object=null,this.setASN1Object=function(t,e,r){this.hT=e,this.isExplicit=t,this.asn1Object=r,this.isExplicit?(this.hV=this.asn1Object.getEncodedHex(),this.hTLV=null,this.isModified=!0):(this.hV=null,this.hTLV=r.getEncodedHex(),this.hTLV=this.hTLV.replace(/^../,e),this.isModified=!1)},this.getFreshValueHex=function(){return this.hV},void 0!==t&&(void 0!==t.tag&&(this.hT=t.tag),void 0!==t.explicit&&(this.isExplicit=t.explicit),void 0!==t.obj&&(this.asn1Object=t.obj,this.setASN1Object(this.isExplicit,this.hT,this.asn1Object)))},gt(dt.asn1.DERTaggedObject,dt.asn1.ASN1Object);var vt,yt,mt=(vt=function(t,e){return vt=Object.setPrototypeOf||{__proto__:[]}instanceof Array&&function(t,e){t.__proto__=e}||function(t,e){for(var r in e)Object.prototype.hasOwnProperty.call(e,r)&&(t[r]=e[r])},vt(t,e)},function(t,e){if(\"function\"!=typeof e&&null!==e)throw new TypeError(\"Class extends value \"+String(e)+\" is not a constructor or null\");function r(){this.constructor=t}vt(t,e),t.prototype=null===e?Object.create(e):(r.prototype=e.prototype,new r)}),bt=function(t){function e(r){var i=t.call(this)||this;return r&&(\"string\"==typeof r?i.parseKey(r):(e.hasPrivateKeyProperty(r)||e.hasPublicKeyProperty(r))&&i.parsePropertiesFrom(r)),i}return mt(e,t),e.prototype.parseKey=function(t){try{var e=0,r=0,i=/^\\s*(?:[0-9A-Fa-f][0-9A-Fa-f]\\s*)+$/.test(t)?g(t):d.unarmor(t),n=w.decode(i);if(3===n.sub.length&&(n=n.sub[2].sub[0]),9===n.sub.length){e=n.sub[1].getHexStringValue(),this.n=P(e,16),r=n.sub[2].getHexStringValue(),this.e=parseInt(r,16);var s=n.sub[3].getHexStringValue();this.d=P(s,16);var o=n.sub[4].getHexStringValue();this.p=P(o,16);var h=n.sub[5].getHexStringValue();this.q=P(h,16);var a=n.sub[6].getHexStringValue();this.dmp1=P(a,16);var u=n.sub[7].getHexStringValue();this.dmq1=P(u,16);var c=n.sub[8].getHexStringValue();this.coeff=P(c,16)}else{if(2!==n.sub.length)return!1;if(n.sub[0].sub){var f=n.sub[1].sub[0];e=f.sub[0].getHexStringValue(),this.n=P(e,16),r=f.sub[1].getHexStringValue(),this.e=parseInt(r,16)}else e=n.sub[0].getHexStringValue(),this.n=P(e,16),r=n.sub[1].getHexStringValue(),this.e=parseInt(r,16)}return!0}catch(t){return!1}},e.prototype.getPrivateBaseKey=function(){var t={array:[new dt.asn1.DERInteger({int:0}),new dt.asn1.DERInteger({bigint:this.n}),new dt.asn1.DERInteger({int:this.e}),new dt.asn1.DERInteger({bigint:this.d}),new dt.asn1.DERInteger({bigint:this.p}),new dt.asn1.DERInteger({bigint:this.q}),new dt.asn1.DERInteger({bigint:this.dmp1}),new dt.asn1.DERInteger({bigint:this.dmq1}),new dt.asn1.DERInteger({bigint:this.coeff})]};return new dt.asn1.DERSequence(t).getEncodedHex()},e.prototype.getPrivateBaseKeyB64=function(){return f(this.getPrivateBaseKey())},e.prototype.getPublicBaseKey=function(){var t=new dt.asn1.DERSequence({array:[new dt.asn1.DERObjectIdentifier({oid:\"1.2.840.113549.1.1.1\"}),new dt.asn1.DERNull]}),e=new dt.asn1.DERSequence({array:[new dt.asn1.DERInteger({bigint:this.n}),new dt.asn1.DERInteger({int:this.e})]}),r=new dt.asn1.DERBitString({hex:\"00\"+e.getEncodedHex()});return new dt.asn1.DERSequence({array:[t,r]}).getEncodedHex()},e.prototype.getPublicBaseKeyB64=function(){return f(this.getPublicBaseKey())},e.wordwrap=function(t,e){if(!t)return t;var r=\"(.{1,\"+(e=e||64)+\"})( +|$\\n?)|(.{1,\"+e+\"})\";return t.match(RegExp(r,\"g\")).join(\"\\n\")},e.prototype.getPrivateKey=function(){var t=\"-----BEGIN RSA PRIVATE KEY-----\\n\";return t+=e.wordwrap(this.getPrivateBaseKeyB64())+\"\\n\",t+=\"-----END RSA PRIVATE KEY-----\"},e.prototype.getPublicKey=function(){var t=\"-----BEGIN PUBLIC KEY-----\\n\";return t+=e.wordwrap(this.getPublicBaseKeyB64())+\"\\n\",t+=\"-----END PUBLIC KEY-----\"},e.hasPublicKeyProperty=function(t){return(t=t||{}).hasOwnProperty(\"n\")&&t.hasOwnProperty(\"e\")},e.hasPrivateKeyProperty=function(t){return(t=t||{}).hasOwnProperty(\"n\")&&t.hasOwnProperty(\"e\")&&t.hasOwnProperty(\"d\")&&t.hasOwnProperty(\"p\")&&t.hasOwnProperty(\"q\")&&t.hasOwnProperty(\"dmp1\")&&t.hasOwnProperty(\"dmq1\")&&t.hasOwnProperty(\"coeff\")},e.prototype.parsePropertiesFrom=function(t){this.n=t.n,this.e=t.e,t.hasOwnProperty(\"d\")&&(this.d=t.d,this.p=t.p,this.q=t.q,this.dmp1=t.dmp1,this.dmq1=t.dmq1,this.coeff=t.coeff)},e}(lt),Tt=r(606),St=void 0!==Tt?null===(yt=Tt.env)||void 0===yt?void 0:\"3.5.4\":void 0,Et=function(){function t(t){void 0===t&&(t={}),this.default_key_size=t.default_key_size?parseInt(t.default_key_size,10):1024,this.default_public_exponent=t.default_public_exponent||\"010001\",this.log=t.log||!1,this.key=t.key||null}return t.prototype.setKey=function(t){t?(this.log&&this.key&&console.warn(\"A key was already set, overriding existing.\"),this.key=new bt(t)):!this.key&&this.log&&console.error(\"A key was not set.\")},t.prototype.setPrivateKey=function(t){this.setKey(t)},t.prototype.setPublicKey=function(t){this.setKey(t)},t.prototype.decrypt=function(t){try{return this.getKey().decrypt(l(t))}catch(t){return!1}},t.prototype.encrypt=function(t){try{return f(this.getKey().encrypt(t))}catch(t){return!1}},t.prototype.encryptOAEP=function(t){try{return f(this.getKey().encrypt(t,ft))}catch(t){return!1}},t.prototype.sign=function(t,e,r){void 0===e&&(e=function(t){return t}),void 0===r&&(r=\"\");try{return f(this.getKey().sign(t,e,r))}catch(t){return!1}},t.prototype.signSha256=function(t){return this.sign(t,function(t){return Q(X(t))},\"sha256\")},t.prototype.verify=function(t,e,r){void 0===r&&(r=function(t){return t});try{return this.getKey().verify(t,l(e),r)}catch(t){return!1}},t.prototype.verifySha256=function(t,e){return this.verify(t,e,function(t){return Q(X(t))})},t.prototype.getKey=function(t){if(!this.key){if(this.key=new bt,t&&\"[object Function]\"==={}.toString.call(t))return void this.key.generateAsync(this.default_key_size,this.default_public_exponent,t);this.key.generate(this.default_key_size,this.default_public_exponent)}return this.key},t.prototype.getPrivateKey=function(){return this.getKey().getPrivateKey()},t.prototype.getPrivateKeyB64=function(){return this.getKey().getPrivateBaseKeyB64()},t.prototype.getPublicKey=function(){return this.getKey().getPublicKey()},t.prototype.getPublicKeyB64=function(){return this.getKey().getPublicBaseKeyB64()},t.version=St,t}()}(),i=i.default}()});";
const HTML_DOCUMENT = "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n  <meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n  <title>马池口助手 v1.1.8</title>\n  <style>\n    :root{font-family:-apple-system,BlinkMacSystemFont,\"Helvetica Neue\",sans-serif;color:#18372e;background:#f4f5ef;--paper:#fff;--ink:#18372e;--muted:#68786e;--line:#dfe6dc;--accent:#236b51;--soft:#eaf1e6;--danger:#ad3c32;color-scheme:light dark}\n    *{box-sizing:border-box}body{margin:0;-webkit-text-size-adjust:100%;font-size:16px}button,input{font:inherit}button{cursor:pointer;-webkit-tap-highlight-color:transparent}button:disabled{cursor:default;opacity:.5}button:focus-visible,input:focus-visible{outline:3px solid #c69b3e;outline-offset:3px}\n    .shell{max-width:640px;min-height:100vh;margin:auto;padding:20px 22px calc(26px + env(safe-area-inset-bottom))}.brand{height:68px}\n    .eyebrow{font-size:11px;font-weight:700;letter-spacing:.18em;color:var(--accent);margin:0 0 12px}h1{font-size:32px;letter-spacing:-.04em;line-height:1.2;margin:0 0 14px;font-weight:750}p{margin:0}.intro{white-space:pre-line;line-height:1.7;color:var(--muted);font-size:14px;margin-bottom:26px}.route-lines{white-space:pre-line;overflow-wrap:anywhere;line-height:1.7}\n    .hero{padding:23px;border-radius:22px;background:var(--accent);color:white;margin:24px 0 18px;text-align:left;width:100%;border:0;display:block}.hero small{display:block;font-size:12px;letter-spacing:.08em;opacity:.75;margin-bottom:30px}.hero strong{font-size:25px;display:flex;justify-content:space-between;align-items:center;gap:14px}.hero p{font-size:13px;margin-top:12px;opacity:.8;line-height:1.5}.arrow{font-size:23px;font-weight:400}\n    .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.tile{border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:18px;text-align:left;padding:19px 16px;min-height:112px}.tile .tile-icon{display:block;font-size:21px;color:var(--accent);margin-bottom:16px}.tile strong{font-size:15px;display:block}.tile small{display:block;font-size:12px;color:var(--muted);margin-top:7px;line-height:1.5}\n    .section-label{color:var(--muted);font-size:11px;letter-spacing:.14em;margin:28px 0 10px}.settings{background:var(--paper);border:1px solid var(--line);border-radius:17px;overflow:hidden}.setting{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:17px 16px;border:0;border-bottom:1px solid var(--line);background:transparent;color:var(--ink);width:100%;text-align:left;font-size:14px}.setting:last-child{border-bottom:0}.setting.danger{color:var(--danger)}\n    .cards{display:grid;gap:12px}.card{background:var(--paper);border:1px solid var(--line);color:var(--ink);padding:20px;border-radius:18px;text-align:left;width:100%;display:block}.card .card-time{font-size:28px;letter-spacing:-.03em;font-weight:720;display:inline-block;margin:0 12px 12px 0;font-variant-numeric:tabular-nums}.card .card-date{font-size:12px;color:var(--muted)}.card .card-name{font-size:16px;line-height:1.6;overflow-wrap:anywhere}.card .card-meta{font-size:12px;color:var(--accent);margin-top:14px;display:block}.card.simple{line-height:1.7;white-space:pre-line;overflow-wrap:anywhere}\n    .panel{border:1px solid var(--line);background:var(--paper);border-radius:20px;padding:23px;margin:22px 0}.panel .route-lines{font-size:17px}.badge{display:inline-block;border-radius:7px;padding:6px 9px;background:var(--soft);color:var(--accent);font-size:11px;letter-spacing:.05em;font-weight:650;margin-bottom:16px}.actions{display:grid;gap:11px;margin-top:25px}.primary,.secondary{width:100%;border-radius:14px;min-height:52px;padding:15px 18px;font-weight:650;line-height:1.4}.primary{background:var(--accent);border:1px solid var(--accent);color:#fff}.primary.danger{background:var(--danger);border-color:var(--danger)}.secondary{border:1px solid var(--line);background:transparent;color:var(--ink)}\n    label{display:block;font-size:13px;color:var(--muted);margin:20px 0 9px}input{display:block;min-width:0;width:100%;padding:16px 14px;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:13px;font-size:17px;line-height:1.4;appearance:none;-webkit-appearance:none}.hint{font-size:12px;color:var(--muted);line-height:1.7;margin-top:18px}.footnote{margin-top:28px;font-size:11px;line-height:1.7;text-align:center;color:var(--muted)}\n    #busy{position:fixed;left:50%;bottom:calc(22px + env(safe-area-inset-bottom));transform:translateX(-50%);background:#18372e;color:white;border:1px solid #426150;padding:13px 20px;border-radius:30px;font-size:13px;box-shadow:0 8px 28px #0002;z-index:10;white-space:nowrap}#busy[hidden]{display:none}.spinner{display:inline-block;width:12px;height:12px;border:2px solid #ffffff60;border-top-color:white;border-radius:50%;margin-right:9px;vertical-align:-2px;animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}\n    .qr-page{background:#f4f5ef;color:#18372e;--paper:#fff;--ink:#18372e;--muted:#68786e;--line:#dfe6dc;--accent:#236b51;--soft:#eaf1e6;color-scheme:light}.ticket{background:white;border:1px solid #dfe6dc;border-radius:23px;text-align:center;padding:25px 20px;margin:2px 0 18px}.ticket h1{font-size:21px;line-height:1.5;letter-spacing:-.02em;overflow-wrap:anywhere}.ticket .time{font-size:49px;font-weight:750;letter-spacing:-.04em;margin:15px 0 6px;font-variant-numeric:tabular-nums}.ticket .date{font-size:13px;color:#68786e}.qr{width:100%;max-width:340px;margin:24px auto 19px;background:#fff}.qr svg{display:block;width:100%;height:auto}.ticket-footer{border-top:1px dashed #dfe6dc;padding-top:17px;font-size:12px;color:#68786e;line-height:1.8}.ticket-footer strong{color:#236b51;font-weight:600}\n    @media(prefers-color-scheme:dark){:root{background:#15221d;--paper:#1d3027;--ink:#e4ede3;--muted:#a1b3a5;--line:#33483a;--accent:#89c4a2;--soft:#2b4535;--danger:#f39c91;color:var(--ink)}.hero,.primary{background:#387d5c;border-color:#387d5c;color:#fff}.primary.danger{background:#a54137;border-color:#a54137}.qr-page .primary{background:#236b51;border-color:#236b51}}\n    @media(max-width:360px){.shell{padding-left:16px;padding-right:16px}h1{font-size:29px}.ticket{padding:22px 12px}.grid{gap:9px}.tile{padding:16px 12px}}\n    html.qr-viewport{height:100%;overflow:hidden;overscroll-behavior:none}\n    body.qr-page{position:fixed;inset:0;height:100vh;height:100dvh;overflow:hidden;overscroll-behavior:none;touch-action:none}\n    .qr-page .shell{height:100%;min-height:0;display:flex;flex-direction:column;padding:12px 16px calc(12px + env(safe-area-inset-bottom));padding-top:max(12px,env(safe-area-inset-top))}\n    .qr-page .brand{flex:0 0 auto;height:clamp(8px,6vh,68px)}\n    .qr-page #content{flex:1;min-height:0;display:grid;grid-template-rows:minmax(0,1fr) auto auto;gap:10px}\n    .qr-page .ticket{min-height:0;margin:0;padding:14px;display:grid;grid-template-rows:auto auto auto auto minmax(0,1fr) auto;gap:6px;overflow:hidden}\n    .qr-page .badge{justify-self:center;margin:0;padding:4px 8px}\n    .qr-page .ticket h1{font-size:clamp(16px,2.5vh,21px);line-height:1.3;margin:0}\n    .qr-page .ticket .time{font-size:clamp(30px,5.8vh,49px);line-height:1.1;margin:0}\n    .qr-page .qr{min-height:0;height:100%;width:100%;max-width:none;margin:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;overflow:hidden}\n    .qr-page .qr>svg,.qr-hdr-white{grid-area:1/1;width:100%;height:100%;max-width:340px;max-height:340px}\n    .qr-hdr-white{display:none;object-fit:contain;dynamic-range-limit:no-limit}\n    @media(dynamic-range:high){\n      .qr.hdr-ready>.qr-hdr-white{display:block}\n      .qr.hdr-ready>svg>rect{visibility:hidden}\n      .qr-page .actions{grid-template-columns:minmax(0,1fr) auto;gap:8px}\n      .qr-page .actions .qr-hdr-toggle{display:block}\n    }\n    .qr-page .ticket-footer{padding-top:6px;line-height:1.4}\n    .qr-page .actions{margin:0}\n    .qr-page .primary{min-height:44px;padding:11px 16px}\n    .qr-hdr-toggle{display:none;min-height:44px;padding:11px 12px;font-size:14px;white-space:nowrap}\n    .qr-page .footnote{margin:0;font-size:10px;line-height:1.4}\n    @media(max-height:500px) and (min-width:500px){\n      .qr-page .shell{max-width:900px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right))}\n      .qr-page .brand{height:8px}\n      .qr-page #content{grid-template-columns:minmax(0,1fr) 150px;grid-template-rows:minmax(0,1fr) auto}\n      .qr-page .ticket{grid-area:1 / 1 / 3 / 2;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);grid-template-rows:auto auto auto auto minmax(0,1fr) auto;align-items:center;padding:10px}\n      .qr-page .ticket>*{grid-column:1}\n      .qr-page .ticket .qr{grid-area:1 / 2 / 7 / 3}\n      .qr-page .ticket-footer{grid-row:6}\n      .qr-page .actions{grid-area:1 / 2;align-self:end;grid-template-columns:minmax(0,1fr)}\n      .qr-page .footnote{grid-area:2 / 2}\n    }\n    @media(prefers-reduced-motion:reduce){.spinner{animation:none}}\n  </style>\n</head>\n<body>\n  <div class=\"shell\"><header class=\"brand\" aria-hidden=\"true\"></header><main id=\"content\" aria-live=\"polite\"><h1>马池口助手</h1><p class=\"intro\">正在连接界面…</p><p class=\"hint\">v1.1.8 · 如果长时间停在这里，请关闭窗口后重新运行最新脚本。</p></main></div>\n  <div id=\"busy\" role=\"status\" hidden><span class=\"spinner\" aria-hidden=\"true\"></span><span id=\"busy-text\">正在处理，请稍候</span></div>\n  <script>\n    (() => {\n      'use strict';\n      const root = document.getElementById('content');\n      const busy = document.getElementById('busy');\n      // The JPEG itself decodes to pure SDR white when WebKit does not apply the gain map.\n      const qrHdrWhite = 'data:image/jpeg;base64,/9j/4AAUSkZJRgABAQEBLAEsAABBTVBG/+EAvkV4aWYAAE1NACoAAAAIAAUBGgAFAAAAAQAAAEoBGwAFAAAAAQAAAFIBKAADAAAAAQACAAACEwADAAAAAQABAACHaQAEAAAAAQAAAFoAAAAAAAAASAAAAAEAAABIAAAAAQAHkAAABwAAAAQwMjIxkQEABwAAAAQBAgMAoAAABwAAAAQwMTAwoAEAAwAAAAEAAQAAoAIABAAAAAEAAAAQoAMABAAAAAEAAAAQpAYAAwAAAAEAAAAAAAAAAAAA/+IAWE1QRgBNTQAqAAAACAADsAAABwAAAAQwMTAwsAEABAAAAAEAAAACsAIABwAAACAAAAAyAAAAAAADAAAAAAOTAAAAAAAAAAAAAAAAAAA57wAAArMAAAAA/9sAhAABAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/3QAEAAL/wAARCAAQABADAREAAhEBAxEB/8QBogAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoLEAACAQMDAgQDBQUEBAAAAX0BAgMABBEFEiExQQYTUWEHInEUMoGRoQgjQrHBFVLR8CQzYnKCCQoWFxgZGiUmJygpKjQ1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4eLj5OXm5+jp6vHy8/T19vf4+foBAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKCxEAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD+/igAoA//0P7+KACgD//Z/9j/4QSjaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wLwA8eDp4bXBtZXRhIHhtbG5zOng9ImFkb2JlOm5zOm1ldGEvIiB4OnhtcHRrPSJYTVAgQ29yZSA2LjAuMCI+CiAgIDxyZGY6UkRGIHhtbG5zOnJkZj0iaHR0cDovL3d3dy53My5vcmcvMTk5OS8wMi8yMi1yZGYtc3ludGF4LW5zIyI+CiAgICAgIDxyZGY6RGVzY3JpcHRpb24gcmRmOmFib3V0PSIiCiAgICAgICAgICAgIHhtbG5zOmFwZGk9Imh0dHA6Ly9ucy5hcHBsZS5jb20vcGl4ZWxkYXRhaW5mby8xLjAvIgogICAgICAgICAgICB4bWxuczpIRFJUb25lTWFwPSJodHRwOi8vbnMuYWRvYmUuY29tL2hkci1nYWluLW1hcC8xLjAvIj4KICAgICAgICAgPGFwZGk6TmF0aXZlRm9ybWF0PjEyNzgyMjY0ODg8L2FwZGk6TmF0aXZlRm9ybWF0PgogICAgICAgICA8YXBkaTpBdXhpbGlhcnlJbWFnZVR5cGU+dXJuOmNvbTphcHBsZTpwaG90bzoyMDIwOmF1eDpoZHJnYWlubWFwPC9hcGRpOkF1eGlsaWFyeUltYWdlVHlwZT4KICAgICAgICAgPGFwZGk6U3RvcmVkRm9ybWF0PjEyNzgyMjY0ODg8L2FwZGk6U3RvcmVkRm9ybWF0PgogICAgICAgICA8SERSVG9uZU1hcDpHYWluTWFwTWF4PjEuNTY4OTEwPC9IRFJUb25lTWFwOkdhaW5NYXBNYXg+CiAgICAgICAgIDxIRFJUb25lTWFwOlZlcnNpb24+MTwvSERSVG9uZU1hcDpWZXJzaW9uPgogICAgICAgICA8SERSVG9uZU1hcDpPZmZzZXRIRFI+MC4wMDAwMTA8L0hEUlRvbmVNYXA6T2Zmc2V0SERSPgogICAgICAgICA8SERSVG9uZU1hcDpHYW1tYT4xLjAwMDAwMDwvSERSVG9uZU1hcDpHYW1tYT4KICAgICAgICAgPEhEUlRvbmVNYXA6T2Zmc2V0U0RSPjAuMDAwMDEwPC9IRFJUb25lTWFwOk9mZnNldFNEUj4KICAgICAgICAgPEhEUlRvbmVNYXA6QmFzZVJlbmRpdGlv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Uo9SvFLpUxZTRFNxU55Ty1P5VCZUU1SBVK5U3FUKVTdVZVWTVcFV71YdVktWeVanVtVXA1cxV2BXjle8V+tYGVhIWHZYpVjUWQNZMVlgWY9ZvlntWhxaS1p7Wqpa2VsJWzhbZ1uXW8db9lwmXFZchly1XOVdFV1FXXVdpl3WXgZeNl5nXpdeyF74XylfWl+KX7tf7GAdYE5gf2CwYOFhE2FEYXVhp2HYYgpiO2JtYp9i0GMCYzRjZmOYY8pj/GQvZGFkk2TGZPhlK2VdZZBlw2X1ZihmW2aOZsFm9GcoZ1tnjmfCZ/VoKWhcaJBoxGj3aStpX2mTacdp/GowamRqmGrNawFrNmtra59r1GwJbD5sc2yobN1tEm1IbX1tsm3obh1uU26Jbr9u9G8qb2Bvlm/NcANwOXBwcKZw3XETcUpxgXG4ce5yJXJdcpRyy3MCczpzcXOpc+B0GHRQdIh0wHT4dTB1aHWgddh2EXZJdoJ2u3bzdyx3ZXeed9d4EHhKeIN4vHj2eS95aXmjed16F3pReot6xXr/ezl7dHuue+l8JHxefJl81H0PfUp9hn3Bffx+OH5zfq9+638mf2J/nn/bgBeAU4CPgMyBCIFFgYKBv4H8gjmCdoKzgvCDLoNrg6mD5oQkhGKEoITehRyFW4WZhdeGFoZVhpOG0ocRh1CHj4fOiA6ITYiNiMyJDIlMiYyJzIoMikyKjYrNiw6LTouPi9CMEYxSjJOM1I0WjVeNmY3ajhyOXo6gjuKPJI9nj6mP7JAukHGQtJD3kTqRfZHBkgSSSJKLks+TE5NXk5uT35QjlGiUrJTxlTaVe5XAlgWWSpaPltWXGpdgl6aX7JgymHiYvpkEmUuZkpnYmh+aZpqtmvSbPJuDm8ucE5xanKKc6p0znXudw54MnlWenZ7mny+feZ/CoAugVaCfoOihMqF8oceiEaJboqai8aM8o4ej0qQdpGiktKUApUull6Xjpi+mfKbIpxWnYqeup/uoSKiWqOOpMal+qcyqGqpoqrarBatTq6Kr8axArI+s3q0trX2tza4crmyuvK8Nr12vra/+sE+woLDxsUKxlLHlsjeyibLbsy2zf7PStCS0d7TKtR21cLXEthe2a7a/txO3Z7e7uBC4ZLi5uQ65Y7m4ug66Y7q5uw+7Zbu7vBK8aLy/vRa9bb3Evhu+c77LvyO/e7/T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';\n      let current = null;\n      let queued = null;\n      const clear = () => { while (root.firstChild) root.removeChild(root.firstChild); };\n      function deliver(answer) {\n        queued = answer;\n      }\n      const node = (tag, text, cls) => { const el = document.createElement(tag); if (text != null) el.textContent = text; if (cls) el.className = cls; return el; };\n      function button(text, cls, fn) { const el = node('button', text, cls); el.type = 'button'; el.addEventListener('click', fn); return el; }\n      function respond(action, value) {\n        if (!current || current.used) return;\n        const pending = current; pending.used = true;\n        root.querySelectorAll('input').forEach(el => { el.value = ''; });\n        root.querySelectorAll('button,input').forEach(el => { el.disabled = true; });\n        document.getElementById('busy-text').textContent = '正在处理，请稍候';\n        root.setAttribute('aria-busy', 'true'); busy.hidden = false;\n        current = null;\n        const answer = { id: pending.id, action };\n        if (value !== undefined) answer.value = value;\n        deliver(answer);\n      }\n      function intro(model, eyebrow) {\n        if (eyebrow) root.append(node('p', eyebrow, 'eyebrow'));\n        root.append(node('h1', model.title));\n        if (model.message) root.append(node('p', model.message, 'intro'));\n      }\n      function actions(primary, cancel = '返回', danger = false) {\n        const group = node('div', null, 'actions');\n        if (primary) group.append(button(primary, 'primary' + (danger ? ' danger' : ''), () => respond('confirm')));\n        if (cancel) group.append(button(cancel, 'secondary', () => respond('cancel')));\n        root.append(group);\n        return group;\n      }\n      function renderHome(model) {\n        intro({ title: '班车' });\n        const descriptions = ['过去 10 分钟 · 未来 60 分钟', '选择出行日期', '出示乘车码 / 取消预约', '查看结果未确认的请求'];\n        const icons = ['↗', '▦', '▣', '↻'];\n        const hero = button('', 'hero', () => respond('select', 0));\n        const heading = node('strong', model.items[0].label); heading.append(node('span', '↗', 'arrow'));\n        hero.append(heading, node('p', descriptions[0])); root.append(hero);\n        const grid = node('div', null, 'grid');\n        for (let i = 1; i < Math.min(model.items.length, 3); i++) {\n          const tile = button('', 'tile', () => respond('select', i));\n          tile.append(node('span', icons[i], 'tile-icon'), node('strong', model.items[i].label), node('small', descriptions[i])); grid.append(tile);\n        }\n        root.append(grid, node('p', '账户与记录', 'section-label'));\n        const settings = node('div', null, 'settings');\n        model.items.slice(3).forEach((item, offset) => {\n          const row = button('', 'setting' + (offset === 2 ? ' danger' : ''), () => respond('select', offset + 3));\n          row.append(node('span', item.label), node('span', '›', 'arrow')); settings.append(row);\n        });\n        root.append(settings);\n      }\n      function renderList(model) {\n        intro(model, '选择 / ' + model.items.length + ' 个选项');\n        const list = node('div', null, 'cards');\n        model.items.forEach((item, index) => {\n          const card = button('', 'card' + (item.time ? '' : ' simple'), () => respond('select', index));\n          if (item.time) {\n            card.append(node('span', item.time, 'card-time'), node('span', item.date, 'card-date'), node('div', item.name, 'card-name'));\n            if (item.meta) card.append(node('span', item.meta, 'card-meta'));\n          } else card.textContent = item.label;\n          list.append(card);\n        });\n        root.append(list); actions(null);\n      }\n      function renderForm(model) {\n        intro(model, model.kind === 'credentials' ? '账户 / 登录' : '补充信息');\n        const form = node('form');\n        const fields = [];\n        const add = (name, labelText, type, value, autocomplete) => {\n          const label = node('label', labelText); label.htmlFor = name;\n          const input = node('input'); input.id = name; input.name = name; input.type = type; input.value = value || ''; input.autocomplete = autocomplete;\n          input.autocapitalize = 'none'; input.spellcheck = false; input.required = true;\n          if (autocomplete === 'one-time-code') input.inputMode = 'numeric';\n          form.append(label, input); fields.push(input);\n        };\n        if (model.kind === 'credentials') {\n          add('username', '学号 / 工号', 'text', model.username, 'username');\n          add('password', 'IAAA 密码', 'password', '', 'current-password');\n        } else add('value', model.title, model.inputType || 'text', model.value, model.inputType === 'date' ? 'off' : 'one-time-code');\n        const group = node('div', null, 'actions'); const submit = node('button', model.kind === 'credentials' ? '登录并保存' : '继续', 'primary'); submit.type = 'submit';\n        group.append(submit, button('返回', 'secondary', () => respond('cancel'))); form.append(group);\n        form.addEventListener('submit', event => {\n          event.preventDefault();\n          if (!form.reportValidity()) return;\n          const value = model.kind === 'credentials' ? { username: fields[0].value.trim(), password: fields[1].value } : fields[0].value.trim();\n          respond('submit', value);\n        });\n        root.append(form);\n        if (model.kind === 'credentials') root.append(node('p', '登录信息保存在 iOS Keychain 中。', 'hint'));\n      }\n      function renderQR(model) {\n        const ticket = node('section', null, 'ticket');\n        ticket.append(node('span', model.codeType, 'badge'), node('h1', model.name), node('div', model.time, 'time'), node('p', model.date, 'date'));\n        const qr = node('div', null, 'qr');\n        // Only native-generated QR SVG enters this field; server text always uses textContent.\n        qr.innerHTML = model.svg;\n        const hdrEnabled = model.hdrEnabled !== false;\n        if (hdrEnabled) {\n          // The SVG and HDR image meet in the same square, including the QR quiet zone.\n          const white = node('img', null, 'qr-hdr-white');\n          white.alt = '';\n          white.addEventListener('load', () => qr.classList.add('hdr-ready'), { once: true });\n          white.src = qrHdrWhite;\n          qr.prepend(white);\n        }\n        ticket.append(qr);\n        const footer = node('div', null, 'ticket-footer');\n        footer.append(node('p', '获取于 ' + model.fetchedAt));\n        ticket.append(footer); root.append(ticket);\n        actions('收起乘车码', null).append(\n          button(hdrEnabled ? '关闭 HDR' : '开启 HDR', 'secondary qr-hdr-toggle', () => respond('toggle-hdr')));\n        root.append(node('p', '收起后恢复原亮度。需要更新乘车码时，请返回重新获取。', 'footnote'));\n      }\n      window.Marchkov = {\n        version: 3,\n        setStatus(message) {\n          if (!busy.hidden) document.getElementById('busy-text').textContent = message;\n          return true;\n        },\n        // Rendering must finish synchronously, before Scriptable presents the window.\n        render(model) {\n          try {\n          current = { id: model.id, used: false };\n          queued = null;\n          clear(); root.removeAttribute('aria-busy'); busy.hidden = true;\n          document.body.classList.toggle('qr-page', model.kind === 'qr');\n          document.documentElement.classList.toggle('qr-viewport', model.kind === 'qr');\n          if (model.kind === 'home') renderHome(model);\n          else if (model.kind === 'list') renderList(model);\n          else if (model.kind === 'credentials' || model.kind === 'input') renderForm(model);\n          else if (model.kind === 'qr') renderQR(model);\n          else {\n            intro({ title: model.title }, model.kind === 'confirm' ? '请核对 / 确认' : '提示');\n            const panel = node('div', null, 'panel');\n            panel.append(node('p', model.message, 'route-lines')); root.append(panel);\n            actions(model.action || '好', model.kind === 'confirm' ? '返回，不执行' : null, model.destructive);\n          }\n          window.scrollTo(0, 0);\n          return { ok: true };\n          } catch (_) {\n            current = null; clear(); busy.hidden = true;\n            root.append(node('h1', '界面绘制失败'), node('p', 'UI-RENDER · 请关闭窗口，替换最新的完整脚本后重试。', 'intro'));\n            return { ok: false, code: 'UI-RENDER' };\n          }\n        },\n        // Always return a primitive string; WKWebView rejects undefined and some nullable bridges.\n        takeEvent() {\n          if (queued) {\n            const answer = queued;\n            queued = null;\n            return JSON.stringify(answer);\n          }\n          if (!current) return JSON.stringify({ action: 'stalled' });\n          return '';\n        },\n        close() {\n          root.querySelectorAll('input').forEach(el => { el.value = ''; });\n          if (current) respond('closed');\n          else deliver({ action: 'closed' });\n          // Do not erase the visible document as a side effect of native presentation completion.\n          busy.hidden = true;\n          return true;\n        },\n      };\n    })();\n  </script>\n</body>\n</html>\n";
/* Marchkov for Scriptable. API protocol references and licenses: README.md. */
const WPROC = 'https://wproc.pku.edu.cn';
const IAAA = 'https://iaaa.pku.edu.cn';
const REDIRECT = WPROC + '/site/login/cas-login?redirect_url=https%3A%2F%2Fwproc.pku.edu.cn%2Fv2%2Fsite%2Findex';
const VAULT_KEY = 'marchkov.scriptable.v1';
const QR_HDR_KEY = 'marchkov.scriptable.qr-hdr';
const DEFAULTS = { previousMinutes: 10, nextMinutes: 60 };
const form = values => Object.keys(values).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(values[k]))).join('&');
const bool = v => v === true || v === 1 || v === '1' || v === 'true';
const beijingDate = (ms = Date.now()) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const beijingClock = (ms = Date.now()) => new Date(ms + 8 * 3600000).toISOString().slice(11, 16);
const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const integer = v => /^(0|[1-9]\d*)$/.test(String(v)) && Number.isSafeInteger(Number(v));

class AppError extends Error {
  constructor(message, code = 'LOCAL') { super(message); this.code = String(code); }
}
class Cancelled extends AppError { constructor() { super('已取消', 'CANCEL'); } }
class BusinessError extends AppError {}

function scheduleTimer(ms, repeats, callback) {
  if (typeof Timer !== 'undefined') return Timer.schedule(ms, repeats, callback);
  // Node-only fallback for offline tests; Scriptable always uses its native Timer.
  const id = setTimeout(callback, ms);
  return { invalidate: () => clearTimeout(id) };
}

async function withTimeout(operation, ms, timerFactory = scheduleTimer) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = timerFactory(ms, false, () => reject(new AppError('等待超时，请返回后重试。', 'TIMEOUT')));
  });
  try { return await Promise.race([Promise.resolve().then(operation), deadline]); }
  finally { if (timer) timer.invalidate(); }
}

function retryableRead(url, method) {
  if (method !== 'GET') return false;
  const { host, path } = parseURL(url);
  if (host === 'iaaa.pku.edu.cn') return /^\/iaaa\/(isShowCode|getPublicKey|isMobileAuthen)\.do$/.test(path);
  return /^\/site\/reservation\/(list-page|my-list-time)$/.test(path) ||
    (path === '/site/reservation/get-sign-qrcode' && /[?&]type=0(?:&|$)/.test(url));
}

function safeMessage(value, fallback) {
  // Only a short business message, never a complete server response / URL / token.
  if (typeof value !== 'string' || /https?:|token|cookie|password|<|\{|\}/i.test(value)) return fallback;
  return value.trim().slice(0, 180) || fallback;
}

function parseURL(url) {
  const m = /^https:\/\/(iaaa\.pku\.edu\.cn|wproc\.pku\.edu\.cn)(\/[^#]*)?$/.exec(url);
  if (!m) throw new AppError('已阻止非北大 HTTPS 地址。');
  return { host: m[1], path: (m[2] || '/').split('?')[0] };
}

function resolveRedirect(current, location) {
  if (typeof location !== 'string') throw new AppError('登录跳转地址缺失。');
  let target = location;
  if (location.startsWith('/') && !location.startsWith('//')) target = 'https://' + parseURL(current).host + location;
  else if (!/^https:\/\//.test(location)) throw new AppError('登录服务器返回了不支持的跳转地址。');
  parseURL(target);
  return target;
}

class CookieJar {
  constructor(items = []) { this.items = Array.isArray(items) ? items : []; }
  clear(host) { this.items = this.items.filter(c => c.host !== host); }
  put(cookie) {
    this.items = this.items.filter(c => !(c.host === cookie.host && c.name === cookie.name && c.path === cookie.path));
    if (cookie.expires == null || cookie.expires > Date.now()) this.items.push(cookie);
  }
  absorb(url, response) {
    const { host, path } = parseURL(url);
    const defaultPath = path.slice(0, path.lastIndexOf('/') + 1) || '/';
    // Request.response.cookies includes HttpOnly cookies, unlike document.cookie.
    for (const c of response.cookies || []) {
      const domain = String(c.domain || host).replace(/^\./, '');
      if (domain !== host && !host.endsWith('.' + domain)) continue;
      if (!/^[^=;\s]+$/.test(c.name) || /[;\r\n]/.test(String(c.value))) continue;
      this.put({ host, name: c.name, value: String(c.value), path: c.path || defaultPath });
    }
    // Preserve expiry / Max-Age where exposed through Set-Cookie headers.
    const headers = response.headers || {};
    const key = Object.keys(headers).find(k => k.toLowerCase() === 'set-cookie');
    const raw = key ? headers[key] : [];
    const lines = (Array.isArray(raw) ? raw : [String(raw)]).flatMap(s => s.split(/,(?=\s*[^\s;,=]+=)/));
    for (const line of lines) {
      const pieces = line.split(';').map(x => x.trim());
      const split = pieces[0].indexOf('=');
      if (split < 1) continue;
      const cookie = { host, name: pieces[0].slice(0, split), value: pieces[0].slice(split + 1), path: defaultPath };
      const attrs = {};
      for (const attr of pieces.slice(1)) {
        const n = attr.indexOf('=');
        attrs[(n < 0 ? attr : attr.slice(0, n)).toLowerCase()] = n < 0 ? '' : attr.slice(n + 1);
      }
      const domain = (attrs.domain || host).replace(/^\./, '');
      if (domain !== host && !host.endsWith('.' + domain)) continue;
      if (attrs.path && attrs.path.startsWith('/')) cookie.path = attrs.path;
      if (attrs.expires) {
        const ts = Date.parse(attrs.expires);
        if (Number.isFinite(ts)) cookie.expires = ts;
      }
      if (/^-?\d+$/.test(attrs['max-age'] || '')) cookie.expires = Date.now() + Number(attrs['max-age']) * 1000;
      if (!/^[^=;\s]+$/.test(cookie.name) || /[;\r\n]/.test(cookie.value)) continue;
      this.put(cookie);
    }
  }
  header(url) {
    const { host, path } = parseURL(url);
    return this.items.filter(c => c.host === host && (c.expires == null || c.expires > Date.now()) &&
      (path === c.path || (path.startsWith(c.path) && (c.path.endsWith('/') || path[c.path.length] === '/'))))
      .sort((a, b) => b.path.length - a.path.length).map(c => c.name + '=' + c.value).join('; ');
  }
}

class Vault {
  constructor(store) {
    this.store = store;
    this.data = { cookies: [], pending: {} };
    const value = store.read();
    this.lastSaved = value || null;
    if (value) {
      try {
        const parsed = JSON.parse(value);
        if (!parsed || !Array.isArray(parsed.cookies) || !parsed.pending || typeof parsed.pending !== 'object') throw Error();
        this.data = parsed;
      } catch (_) { throw new AppError('Keychain 中的记录无法读取。请在 Scriptable 中移除 marchkov.scriptable.v1 后重新配置。'); }
    }
  }
  save() {
    const value = JSON.stringify(this.data);
    if (value === this.lastSaved) return;
    this.store.write(value);
    this.lastSaved = value;
  }
  pendingKey(trip) { return String(this.data.username || '') + ':' + trip.key; }
  hasPending(trip) { return !!this.data.pending[this.pendingKey(trip)]; }
  markPending(trip) { this.data.pending[this.pendingKey(trip)] = { ...trip, savedAt: Date.now() }; this.save(); }
  clearPending(trip) { delete this.data.pending[this.pendingKey(trip)]; this.save(); }
  forget() { this.data = { cookies: [], pending: this.data.pending }; this.save(); }
}

class Transport {
  constructor(vault, requestFactory, options = {}) {
    this.vault = vault;
    this.jar = new CookieJar(vault.data.cookies);
    this.requestFactory = requestFactory;
    this.timerFactory = options.timerFactory || scheduleTimer;
    this.onRetry = options.onRetry || (async () => {});
    this.isClosed = options.isClosed || (() => false);
  }
  persist() {
    this.vault.data.cookies = this.jar.items.filter(c => c.host === 'wproc.pku.edu.cn')
      .sort((a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name));
    this.vault.save();
  }
  async send(url, method = 'GET', values = null, follow = false) {
    const retryable = retryableRead(url, method);
    for (let attempt = 0; ; attempt++) {
      if (this.isClosed()) throw new Cancelled();
      try { return await this.sendOnce(url, method, values, follow); }
      catch (error) {
        if (!retryable || attempt >= 1 || !['TIMEOUT', 'NETWORK', 'RETRY_HTTP'].includes(error.code)) throw error;
        if (this.isClosed()) throw new Cancelled();
        await this.onRetry();
        await new Promise(resolve => this.timerFactory(500, false, resolve));
      }
    }
  }
  async sendOnce(url, method, values, follow) {
    for (let count = 0; count < 6; count++) {
      if (this.isClosed()) throw new Cancelled();
      parseURL(url);
      const request = this.requestFactory(url);
      request.method = method;
      request.timeoutInterval = 12;
      request.allowInsecureRequest = false;
      request.headers = {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'Cookie': this.jar.header(url),
      };
      if (values !== null) {
        request.headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        request.body = form(values);
      }
      request.onRedirect = () => null;
      let body;
      // A separate timer also bounds Request implementations that never settle.
      // A late response cannot reach the cookie persistence or redirect code below.
      try { body = await withTimeout(() => request.loadString(), 12000, this.timerFactory); }
      catch (error) {
        if (error.code === 'TIMEOUT') throw error;
        throw new AppError('网络请求未完成，请返回后重试。', 'NETWORK');
      }
      const response = request.response || {};
      this.jar.absorb(url, response);
      if (parseURL(url).host === 'wproc.pku.edu.cn' && !this.suspendPersistence) this.persist();
      const status = response.statusCode;
      if ([301, 302, 303, 307, 308].includes(status)) {
        if (!follow) throw new AppError('登录会话失效，请重新登录后再操作。', 'AUTH');
        const key = Object.keys(response.headers || {}).find(k => k.toLowerCase() === 'location');
        url = resolveRedirect(url, key && response.headers[key]);
        if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) { method = 'GET'; values = null; }
        continue;
      }
      if (status === 401 || status === 403) throw new AppError('登录会话失效或访问被拒绝。', 'AUTH');
      if ([502, 503, 504].includes(status)) throw new AppError('服务器暂时不可用，请返回后重试（HTTP ' + status + '）。', 'RETRY_HTTP');
      if (status < 200 || status >= 300 || !status) throw new AppError('服务器请求失败（HTTP ' + (status || '未知') + '）。', 'HTTP');
      return body;
    }
    throw new AppError('登录跳转次数过多。');
  }
  async json(url, method = 'GET', values = null) {
    const body = await this.send(url, method, values);
    let data;
    try { data = JSON.parse(body); }
    catch (_) {
      if (/iaaa|oauthlogin|cas-login/i.test(body)) throw new AppError('登录会话已失效。', 'AUTH');
      throw new AppError('服务器返回的不是 JSON，请稍后重试。', 'FORMAT');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('服务器响应格式已变化。', 'FORMAT');
    return data;
  }
}

function iaaaFailure(data) {
  const code = String(data.errors && data.errors.code || 'IAAA');
  const known = { E01: '账号或密码错误，请重新输入。', E03: 'IAAA 要求图形验证码。请先在官方 IAAA 网页完成验证后重试；本脚本不会绕过图形验证。', E04: '短信或邮件验证码错误或过期。', E05: 'OTP 手机令牌错误或过期。', E07: '账号校验失败。' };
  return new AppError(known[code] || safeMessage(data.errors && data.errors.msg || data.message, 'IAAA 登录失败。'), code);
}

class Auth {
  constructor(transport, vault, ui, encrypt) { Object.assign(this, { transport, vault, ui, encrypt }); }
  // Only wrap read operations: mutations must never be replayed after authentication.
  async read(operation) {
    if (this.ui.closed) throw new Cancelled();
    try { return await operation(); }
    catch (error) {
      if (error.code !== 'AUTH') throw error;
      if (this.ui.closed) throw new Cancelled();
      this.transport.jar.clear('wproc.pku.edu.cn'); this.transport.persist();
      await this.login();
      if (this.ui.closed) throw new Cancelled();
      return operation();
    }
  }
  async login(forcePrompt = false) {
    let username = this.vault.data.username;
    let password = this.vault.data.password;
    if (forcePrompt || !username || !password) {
      const input = await this.ui.credentials(username || '');
      if (!input) throw new Cancelled();
      username = input.username.trim(); password = input.password;
    }
    if (!username || !password) throw new AppError('请输入账号和密码。');
    const t = this.transport;
    t.jar.clear('iaaa.pku.edu.cn');
    await t.send(IAAA + '/iaaa/oauth.jsp?' + form({ appID: 'wproc', appName: '办事大厅预约版', redirectUrl: REDIRECT }), 'GET', null, true);
    const captcha = await t.json(IAAA + '/iaaa/isShowCode.do');
    if (bool(captcha.success)) throw iaaaFailure({ errors: { code: 'E03' } });
    const key = await t.json(IAAA + '/iaaa/getPublicKey.do');
    if (key.success !== true || typeof key.key !== 'string' || !key.key) throw new AppError('无法获取 IAAA 加密公钥。');
    const query = { userName: username, appId: 'wproc', _rand: Date.now() };
    const challenge = await t.json(IAAA + '/iaaa/isMobileAuthen.do?' + form(query));
    let smsCode = '', otpCode = '';
    if (!bool(challenge.success)) throw iaaaFailure(challenge);
    if (bool(challenge.isMobileAuthen)) {
      const mode = String(challenge.authenMode).toUpperCase();
      if (mode === 'SMS') {
        const label = bool(challenge.emailSuitable) ? '邮件或短信验证码' : '短信验证码';
        if (!await this.ui.confirm('登录验证', 'IAAA 要求' + label + '，是否发送？', '发送验证码')) throw new Cancelled();
        const sent = await t.json(IAAA + '/iaaa/sendSMSCode.do?' + form({ ...query, _rand: Date.now() }));
        if (!bool(sent.success)) throw iaaaFailure(sent);
        smsCode = await this.ui.input(label, '请输入本次收到的验证码。');
        if (smsCode === null) throw new Cancelled();
        if (!smsCode.trim()) throw new AppError('验证码不能为空。');
      } else if (mode === 'OTP') {
        otpCode = await this.ui.input('OTP 手机令牌', '请输入当前动态验证码。');
        if (otpCode === null) throw new Cancelled();
        if (!otpCode.trim()) throw new AppError('验证码不能为空。');
      } else { throw new AppError('IAAA 要求未支持的验证方式，请使用官方入口。'); }
    }
    const encrypted = await this.encrypt(password, key.key);
    const result = await t.json(IAAA + '/iaaa/oauthlogin.do', 'POST', {
      appid: 'wproc', userName: username, password: encrypted,
      ...(key.version == null ? {} : { keyVersion: key.version }),
      randCode: '',
      smsCode: smsCode.trim(), otpCode: otpCode.trim(), remTrustChk: 'false', redirUrl: REDIRECT,
    });
    if (result.success !== true || typeof result.token !== 'string' || !result.token) {
      const error = iaaaFailure(result);
      if (error.code === 'E01' && (!this.vault.data.username || username === this.vault.data.username)) { delete this.vault.data.password; this.vault.save(); }
      throw error;
    }
    t.jar.clear('wproc.pku.edu.cn');
    this.vault.data.cookies = []; this.vault.save();
    t.suspendPersistence = true;
    try {
      // Never persist a new account's cookies alongside the old account's credentials.
      // The IAAA token is a one-time exchange credential; retain WProc cookies instead.
      const exchanged = await t.send(WPROC + '/site/login/cas-login?' + form({ redirect_url: WPROC + '/v2/site/index', _rand: Date.now(), token: result.token }), 'GET', null, true);
      if (!t.jar.header(WPROC + '/site/reservation/list-page') || (typeof exchanged === 'string' && /oauthlogin|iaaa\.pku\.edu\.cn\/iaaa\/oauth/i.test(exchanged))) {
        throw new AppError('预约系统会话建立失败，请重试。', 'AUTH');
      }
      this.vault.data.username = username;
      this.vault.data.password = password;
      t.persist();
    } catch (error) {
      t.jar.clear('wproc.pku.edu.cn'); t.persist(); throw error;
    } finally {
      t.suspendPersistence = false;
      t.jar.clear('iaaa.pku.edu.cn');
    }
  }
}

function normalizeTime(value) {
  const m = /^(\d{1,2}):(\d{2})(?::00)?$/.exec(String(value || '').trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? m[1].padStart(2, '0') + ':' + m[2] : null;
}
function normalizeDate(value) {
  const s = String(value || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const ms = Date.parse(s + 'T00:00:00+08:00');
  return Number.isFinite(ms) && beijingDate(ms) === s ? s : null;
}
function normalizeSchedules(list) {
  if (!Array.isArray(list)) throw new AppError('班次列表格式已变化。', 'FORMAT');
  const result = new Map();
  for (const bus of list) {
    if (!bus || !integer(bus.id) || !bus.table || typeof bus.name !== 'string') continue;
    const slots = [];
    const visit = node => {
      if (!node || typeof node !== 'object') return;
      if ('time_id' in node) slots.push(node);
      else Object.values(node).forEach(visit);
    };
    visit(bus.table);
    for (const slot of slots) {
      const date = normalizeDate(slot.date || slot.abscissa);
      const time = normalizeTime(slot.yaxis);
      // API examples use sub_resource_id=0. Do not guess special sub-resource semantics.
      if (!date || !time || !integer(slot.time_id) || (slot.sub_id != null && Number(slot.sub_id) !== 0)) continue;
      const rawMargin = slot.row && slot.row.margin;
      const margin = rawMargin !== null && rawMargin !== undefined && String(rawMargin).trim() !== '' ? Number(rawMargin) : NaN;
      const trip = { resourceId: String(bus.id), name: bus.name, date, time, period: Number(slot.time_id), margin,
        departure: Date.parse(date + 'T' + time + ':00+08:00') };
      trip.key = [trip.resourceId, date, trip.period, time].join('|');
      result.set(trip.key, trip);
    }
  }
  return [...result.values()].sort((a, b) => a.departure - b.departure || a.name.localeCompare(b.name) || a.period - b.period);
}
function normalizeReservations(list, now = Date.now()) {
  if (!Array.isArray(list)) throw new AppError('预约列表格式已变化。', 'FORMAT');
  const items = [];
  for (const r of list) {
    // my-list-time returns reservations across all WProc halls; skip non-shuttle halls (hall_id !== 1).
    if (r && r.hall_id != null && Number(r.hall_id) !== 1) continue;
    if (!r || !integer(r.status)) throw new AppError('预约记录缺少状态，已停止操作。', 'FORMAT');
    // Match Marchkov-Helper's reservation page: only status 7 and future departures.
    // The query's status=0 is a list filter, not the status on each returned record.
    if (Number(r.status) !== 7) continue;
    const rawTime = String(r.appointment_tim || '').trim();
    const m = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2}(?::00)?)$/.exec(rawTime);
    if (!m) {
      // Other WProc halls (e.g. rooms/venues) use time ranges such as "YYYY-MM-DD 14:00-16:00".
      const range = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2}(?::00)?)\s*[-~～]\s*(\d{1,2}:\d{2}(?::00)?)$/.exec(rawTime);
      if (range && normalizeDate(range[1]) && normalizeTime(range[2]) && normalizeTime(range[3])) continue;
      throw new AppError('预约时间格式已变化，已停止操作。', 'FORMAT');
    }
    if (!normalizeDate(m[1]) || !normalizeTime(m[2])) throw new AppError('预约时间格式已变化，已停止操作。', 'FORMAT');
    if (Date.parse(m[1] + 'T' + normalizeTime(m[2]) + ':00+08:00') <= now) continue;
    // status=0 records use periodList[0].id; retain compatibility with flat IDs.
    const period = Array.isArray(r.periodList) && r.periodList[0];
    const dataId = period && period.id != null ? period.id : r.hall_appointment_data_id;
    if (!integer(r.id) || !integer(dataId)) throw new AppError('预约记录缺少标识，已停止操作。', 'FORMAT');
    items.push({ id: String(r.id), dataId: String(dataId), resourceId: r.resource_id == null ? null : String(r.resource_id),
      name: String(r.resource_name || '班车'), date: m[1], time: normalizeTime(m[2]) });
  }
  return items;
}
function matchingReservations(trip, reservations) {
  return reservations.filter(r => (r.resourceId !== null ? r.resourceId === trip.resourceId : r.name === trip.name) && r.date === trip.date && r.time === trip.time);
}
function nearby(trips, now, settings = DEFAULTS) {
  return trips.filter(t => t.departure >= now - settings.previousMinutes * 60000 && t.departure <= now + settings.nextMinutes * 60000);
}

class API {
  constructor(transport, now = () => Date.now()) { this.transport = transport; this.now = now; }
  async call(endpoint, values = {}, method = 'GET') {
    const url = WPROC + '/site/reservation/' + endpoint + (method === 'GET' ? '?' + form(values) : '');
    const data = await this.transport.json(url, method, method === 'POST' ? values : null);
    if (String(data.e) === '10042') throw new BusinessError('登录会话已失效，请重新登录。', 'AUTH');
    if (String(data.e) !== '0') {
      if (data.e === undefined || data.e === null) throw new AppError('预约接口缺少业务状态，请先核实结果。', 'FORMAT');
      throw new BusinessError(safeMessage(data.m, '服务器拒绝本次操作。'), data.e);
    }
    return data.d;
  }
  async schedules(date) {
    const d = await this.call('list-page', { hall_id: 1, time: date, p: 1, page_size: 0 });
    return normalizeSchedules(d && d.list);
  }
  async reservations() {
    const now = this.now();
    const d = await this.call('my-list-time', { p: 1, page_size: 0, status: 0, sort_time: true, sort: 'desc',
      date_sta: beijingDate(now), date_end: beijingDate(now + 6 * 86400000) });
    return normalizeReservations(d && d.data, this.now());
  }
  launch(trip) {
    return this.call('launch', { resource_id: trip.resourceId, data: JSON.stringify([{ date: trip.date, period: trip.period, sub_resource_id: 0 }]) }, 'POST');
  }
  cancel(reservation) { return this.call('single-time-cancel', { appointment_id: reservation.id, 'data_id[0]': reservation.dataId }, 'POST'); }
  async qr(reservation) {
    const d = await this.call('get-sign-qrcode', { type: 0, id: reservation.id, hall_appointment_data_id: reservation.dataId });
    return this.requireCode(d);
  }
  async temporary(trip) {
    const d = await this.call('get-sign-qrcode', { type: 1, resource_id: trip.resourceId, text: trip.time });
    return this.requireCode(d);
  }
  requireCode(d) {
    if (!d || typeof d.code !== 'string' || !d.code.trim()) throw new AppError('服务器没有返回有效的乘车码。');
    return d.code;
  }
}

const tripDetails = t => t.name + '\n' + t.date + ' ' + t.time;

async function settledReads(requests) {
  // Drain the entire batch before a possible re-login changes the session cookies.
  const results = await Promise.allSettled(requests);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
  return results.map(result => result.value);
}

async function readTimetable(api, dates) {
  const uniqueDates = [...new Set(dates)];
  const results = await settledReads([...uniqueDates.map(date => api.schedules(date)), api.reservations()]);
  const reservations = results.pop();
  const trips = [...new Map(results.flat().map(trip => [trip.key, trip])).values()]
    .sort((a, b) => a.departure - b.departure);
  return { trips, reservations };
}

class Controller {
  constructor(api, ui, vault, now = () => Date.now()) { Object.assign(this, { api, ui, vault, now }); this.busy = false; }
  async selectTrip(trips, reservations) {
    if (!trips.length) { await this.ui.message('没有匹配班次', '可以改用“按日期查询”查看其他班次。'); return; }
    // Multiple candidates are always explicitly chosen. One candidate still needs confirmation below.
    const trip = trips.length === 1 ? trips[0] : await this.ui.choose('选择班次', '请核对完整路线、日期和发车时间。', trips,
      t => t.date + ' ' + t.time + ' · ' + t.name + (matchingReservations(t, reservations).length ? ' · 已预约' : ' · 余票 ' + (Number.isFinite(t.margin) ? t.margin : '未知')));
    if (trip) await this.handleTrip(trip, reservations);
  }
  async handleTrip(trip, reservations = []) {
    if (this.busy) return;
    this.busy = true;
    try {
      const existing = matchingReservations(trip, reservations);
      if (existing.length) {
        this.vault.clearPending(trip);
        const reservation = existing.length === 1 ? existing[0] : await this.ui.choose('选择已有预约', tripDetails(trip), existing, r => '预约 ' + r.id + ' / ' + r.dataId);
        if (reservation) await this.showReservation(reservation);
        return;
      }
      if (this.vault.hasPending(trip)) throw new AppError('这个班次有一笔待核实提交。请先查看“我的预约”，或在“待核实提交”中核实后解锁。');
      if (trip.departure <= this.now()) {
        if (trip.date !== beijingDate(this.now()) || trip.departure < this.now() - DEFAULTS.previousMinutes * 60000) throw new AppError('已超出临时码查询范围。');
        if (!await this.ui.confirm('获取临时码？', tripDetails(trip) + '\n临时码不代表已预约，能否乘车以校方规则为准。', '获取临时码')) return;
        if (trip.date !== beijingDate(this.now()) || trip.departure < this.now() - DEFAULTS.previousMinutes * 60000) throw new AppError('班次已超出临时码查询范围，请重新查询。');
        await this.ui.showQR(await this.api.temporary(trip), trip, '临时码');
        return;
      }
      // Use the displayed data; the submit response is authoritative for availability.
      if (!await this.ui.confirm('确认预约？', tripDetails(trip) + '\n查询时余票：' + trip.margin, '确认预约')) return;
      if (this.ui.closed) throw new Cancelled();
      if (trip.departure <= this.now()) throw new AppError('确认期间班次已发车，请重新查询。');
      this.vault.markPending(trip); // Durable before POST; survives interruption / app termination.
      let result;
      try { result = await this.api.launch(trip); }
      catch (e) {
        if (e instanceof BusinessError || e.code === 'AUTH') { this.vault.clearPending(trip); throw e; }
        throw new AppError('预约提交结果未能确认。请先查看“我的预约”或官方页面，本次不会自动重试。', 'UNCERTAIN');
      }
      this.vault.clearPending(trip);
      // Booking success and QR retrieval are separate. A QR error must never re-submit.
      try {
        let reservation;
        if (result && integer(result.id) && integer(result.hall_appointment_data_id)) {
          reservation = { ...trip, id: String(result.id), dataId: String(result.hall_appointment_data_id) };
        } else {
          const matches = matchingReservations(trip, await this.api.reservations());
          if (matches.length !== 1) throw new AppError('暂时无法唯一匹配预约记录。');
          reservation = matches[0];
        }
        await this.showReservation(reservation);
      } catch (error) {
        if (this.ui.closed || error instanceof Cancelled) throw error;
        await this.ui.message('预约已成功', '乘车码暂时未能显示。请从“我的预约”重新获取，无需再次预约。');
      }
    } finally { this.busy = false; }
  }
  async showReservation(reservation) { await this.ui.showQR(await this.api.qr(reservation), reservation, '乘车码'); }
  async myReservations(initialItems) {
    const items = initialItems || await this.api.reservations();
    if (!items.length) { await this.ui.message('暂无当前预约', '如果刚刚提交，请稍后刷新核实。'); return; }
    const r = await this.ui.choose('我的预约', '选择要查看的班次。', items, tripDetails);
    if (!r) return;
    const action = await this.ui.choose('预约详情', tripDetails(r), ['乘车码', '取消预约'], x => x);
    if (action === '乘车码') await this.showReservation(r);
    if (action === '取消预约') {
      if (!await this.ui.confirm('确认取消预约？', tripDetails(r), '取消这笔预约', true)) return;
      try { await this.api.cancel(r); }
      catch (e) {
        if (e instanceof BusinessError || e.code === 'AUTH') throw e;
        throw new AppError('取消结果未能确认，请刷新“我的预约”核实。本次不会自动重试。');
      }
      await this.ui.message('已取消预约', tripDetails(r));
    }
  }
  async resolvePending(fetchReservations = () => this.api.reservations()) {
    const prefix = String(this.vault.data.username || '') + ':';
    const entries = Object.entries(this.vault.data.pending).filter(([key]) => key.startsWith(prefix));
    if (!entries.length) { await this.ui.message('没有待核实提交', '目前没有结果不明的预约请求。'); return; }
    const entry = await this.ui.choose('待核实提交', '先检查服务器记录，再决定是否解除重复提交保护。', entries, ([, t]) => tripDetails(t));
    if (!entry) return;
    const [key, trip] = entry;
    const matches = matchingReservations(trip, await fetchReservations());
    if (matches.length) {
      delete this.vault.data.pending[key]; this.vault.save();
      await this.showReservation(matches[0]); return;
    }
    if (await this.ui.confirm('已核实没有预约？', tripDetails(trip) + '\n当前列表尚无记录。请确认已在官方页面核实没有这笔预约，再解除保护；这一步不会提交预约。', '已核实，解除保护', true)) {
      delete this.vault.data.pending[key]; this.vault.save();
    }
  }
}

class ScreenBrightness {
  constructor(device) { this.device = device; this.original = null; }
  maximize() {
    if (this.original === null) this.original = this.device.screenBrightness();
    this.device.setScreenBrightness(1);
  }
  restore() {
    if (this.original === null) return;
    this.device.setScreenBrightness(this.original);
    this.original = null;
  }
}

class ScriptableUI {
  constructor(options = {}) {
    this.view = options.view || new WebView();
    this.brightness = options.brightness || new ScreenBrightness(Device);
    this.qrHDRStore = options.qrHDRStore;
    this.html = options.html === undefined ? HTML_DOCUMENT : options.html;
    this.closed = false;
    this.started = false;
    this.sequence = 0;
    this.timerFactory = options.timerFactory || ((ms, repeats, callback) => Timer.schedule(ms, repeats, callback));
    this.deadlineTimerFactory = options.deadlineTimerFactory || scheduleTimer;
    this.closeListeners = new Set();
    this.closedPromise = new Promise(resolve => { this.resolveClosed = resolve; });
  }
  async bounded(operation) {
    if (this.closed) throw new Cancelled();
    let onClose;
    const closed = new Promise((_, reject) => {
      onClose = () => reject(new Cancelled()); this.closeListeners.add(onClose);
    });
    try {
      return await withTimeout(() => Promise.race([Promise.resolve().then(operation), closed]), 8000, this.deadlineTimerFactory);
    } finally { this.closeListeners.delete(onClose); }
  }
  async setStatus(message) {
    if (this.closed || !this.started || this.failed) return;
    try { await this.bounded(() => this.view.evaluateJavaScript('window.Marchkov.setStatus(' + JSON.stringify(message) + ')')); }
    catch (_) { /* A status update must not prevent the actual request retry. */ }
  }
  async start() {
    if (this.started) return;
    try {
      await this.bounded(() => this.view.loadHTML(this.html));
      const ready = await this.bounded(() => this.view.evaluateJavaScript('Boolean(window.Marchkov && window.Marchkov.version === 3 && typeof window.Marchkov.render === "function" && typeof window.Marchkov.takeEvent === "function")'));
      if (ready !== true) throw new Error('UI-BOOT');
      this.started = true;
    } catch (_) {
      await this.fail('UI-BOOT');
      throw new AppError('HTML 初始化失败（UI-BOOT）。', 'UI');
    }
  }
  showWindow() {
    if (this.presentation || this.closed) return;
    // The first page has already been rendered by a completed, non-callback evaluation.
    this.presentation = this.view.present(false).then(() => this.didClose(), () => this.didClose());
  }
  async fail(code) {
    this.failed = true;
    this.brightness.restore();
    const version = typeof APP_VERSION === 'string' ? APP_VERSION : 'development';
    const html = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:28px;background:white;color:#18372e;font:17px -apple-system;line-height:1.8"><h1>马池口助手</h1><h2>界面未能初始化</h2><p>诊断代码：' + code + '</p><p>请关闭此窗口，确认已替换最新 Marchkov.js 的完整内容后重试。如仍失败，请提供此诊断代码。</p><small>v' + version + '</small></body>';
    try { await this.bounded(() => this.view.loadHTML(html)); }
    catch (_) { this.didClose(); return; }
    this.started = true;
    this.showWindow();
  }
  didClose() {
    if (this.closed) return;
    this.closed = true;
    for (const listener of this.closeListeners) listener();
    this.closeListeners.clear();
    try { this.brightness.restore(); } catch (_) { /* finish() will retry restoration. */ }
    this.resolveClosed({ action: 'closed' });
    // Clear any entered credentials; there is no outstanding callback evaluation.
    this.view.evaluateJavaScript('window.Marchkov.close()').catch(() => {});
  }
  async waitForPoll() {
    let timer, onClose;
    const elapsed = new Promise(resolve => {
      onClose = resolve; this.closeListeners.add(onClose);
      timer = this.timerFactory(100, false, resolve);
    });
    try { if (!this.closed) await elapsed; }
    finally { if (timer) timer.invalidate(); this.closeListeners.delete(onClose); }
  }
  async finish() {
    try {
      if (this.started && !this.closed) await this.closedPromise;
    } finally { this.brightness.restore(); }
  }
  async recover(model) {
    // Reload only the waiting page, never replay its previously submitted action.
    this.started = false;
    return this.request(model, true);
  }
  async request(model, recovered = false) {
    if (this.closed) throw new Cancelled();
    await this.start();
    if (this.closed) throw new Cancelled();
    if (this.failed) throw new AppError('HTML 界面已停止，请关闭窗口后重试。', 'UI');
    const id = ++this.sequence;
    const payload = JSON.stringify({ ...model, id }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    let rendered;
    try { rendered = await this.bounded(() => this.view.evaluateJavaScript('window.Marchkov.render(' + payload + ')')); }
    catch (error) {
      if (error.code === 'TIMEOUT' && !recovered && !this.closed) return this.recover(model);
      rendered = null;
    }
    if (!rendered || rendered.ok !== true) {
      if (this.closed) throw new Cancelled();
      await this.fail('UI-RENDER');
      throw new AppError('HTML 页面绘制失败（UI-RENDER）。', 'UI');
    }
    if (this.closed) throw new Cancelled();
    this.showWindow();
    let answer, stalledPolls = 0, polledOk = false;
    try {
      while (!answer && !this.closed) {
        // Yield before the first poll as well, so the native presentation can paint.
        await this.waitForPoll();
        if (this.closed) throw new Cancelled();
        try {
          const raw = await this.bounded(() => this.view.evaluateJavaScript('window.Marchkov.takeEvent()'));
          answer = typeof raw === 'string' ? (raw ? JSON.parse(raw) : null) : raw;
          if (answer && answer.action === 'stalled') {
            if (!recovered || polledOk) return this.recover(model);
            throw new AppError('HTML 交互连接失败（UI-BRIDGE）。', 'UI');
          }
          stalledPolls = 0;
          polledOk = true;
        } catch (error) {
          if (this.closed) throw new Cancelled();
          if (error.code === 'TIMEOUT' && stalledPolls === 0) {
            // Returning from iOS background can time out an in-flight poll while the page is still live.
            stalledPolls = 1;
            continue;
          }
          throw error;
        }
      }
    } catch (error) {
      if (this.closed) throw new Cancelled();
      if (error.code === 'TIMEOUT' && (!recovered || polledOk)) return this.recover(model);
      await this.fail('UI-BRIDGE');
      throw new AppError('HTML 交互连接失败（UI-BRIDGE）。', 'UI');
    }
    if (this.closed || !answer || answer.action === 'closed') throw new Cancelled();
    if (answer.id !== id) throw new Cancelled();
    return answer;
  }
  async message(title, message) { await this.request({ kind: 'message', title, message }); }
  async confirm(title, message, action, destructive = false) {
    const result = await this.request({ kind: 'confirm', title, message, action, destructive });
    return result.action === 'confirm';
  }
  async choose(title, message, items, label) {
    const rows = items.map(item => {
      const row = { label: label(item) };
      if (item && typeof item === 'object' && item.time && item.date && item.name) {
        Object.assign(row, { time: item.time, date: item.date, name: item.name });
        row.meta = row.label.includes(' · 已预约') ? '已预约 · 查看乘车码'
          : (Number.isFinite(item.margin) ? '余票 ' + item.margin
          : (row.label.startsWith('预约 ') ? row.label : '查看详情'));
      }
      return row;
    });
    const result = await this.request({ kind: title === '马池口助手' ? 'home' : 'list', title, message, items: rows });
    return result.action === 'select' && Number.isInteger(result.value) && result.value >= 0 && result.value < items.length ? items[result.value] : null;
  }
  async input(title, message, value = '') {
    const result = await this.request({ kind: 'input', title, message, value, inputType: title === '查询日期' ? 'date' : 'text' });
    return result.action === 'submit' && typeof result.value === 'string' ? result.value.trim() : null;
  }
  async credentials(username) {
    const result = await this.request({ kind: 'credentials', title: '登录北大 IAAA', message: '登录一次，之后优先复用已保存的会话。', username });
    const value = result.value;
    return result.action === 'submit' && value && typeof value.username === 'string' && typeof value.password === 'string'
      ? { username: value.username.trim(), password: value.password } : null;
  }
  async showQR(code, trip, type) {
    if (this.closed) throw new Cancelled();
    const qr = qrcode(0, 'M'); qr.addData(code, 'Byte'); qr.make();
    const svg = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })
      .replace('preserveAspectRatio="xMinYMin meet"', 'preserveAspectRatio="xMidYMid meet"');
    if (this.qrHDREnabled === undefined) {
      this.qrHDREnabled = true;
      try { this.qrHDREnabled = this.qrHDRStore?.read() !== 'off'; }
      catch (_) { /* An unavailable preference must not prevent showing the code. */ }
    }
    const model = { kind: 'qr', title: type, codeType: type, name: trip.name, date: trip.date, time: trip.time, svg, fetchedAt: beijingClock() };
    try {
      this.brightness.maximize();
      while (true) {
        const result = await this.request({ ...model, hdrEnabled: this.qrHDREnabled });
        if (result.action !== 'toggle-hdr') return;
        this.qrHDREnabled = !this.qrHDREnabled;
        try { this.qrHDRStore?.write(this.qrHDREnabled ? 'on' : 'off'); }
        catch (_) { /* Keep the user's choice for this run if saving fails. */ }
      }
    } finally { this.brightness.restore(); }
  }
}

async function encryptPassword(password, publicKey) {
  const view = new WebView();
  await withTimeout(() => view.loadHTML('<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'"><script>' + RSA_LIBRARY.replace(/<\/script/gi, '<\\/script') + '</script>'), 8000);
  const value = await withTimeout(() => view.evaluateJavaScript(`(() => {
    if (!window.crypto || !window.crypto.getRandomValues) return "";
    const rsa = new JSEncrypt(); rsa.setPublicKey(${JSON.stringify(publicKey)});
    return rsa.encrypt(${JSON.stringify(password)}) || "";
  })()`), 8000);
  if (typeof value !== 'string' || !value) throw new AppError('密码加密失败，请确认 Scriptable 和 iOS 已更新。');
  return value;
}

async function runScriptable() {
  if (config.runsInWidget || config.runsInAccessoryWidget) {
    const widget = new ListWidget(); widget.addText('马池口助手'); widget.addSpacer(8); widget.addText('点击查询班次');
    widget.url = URLScheme.forRunningScript(); Script.setWidget(widget); Script.complete(); return;
  }
  // Shortcuts can present this HTML interface even when runsInApp is false.
  // Consent is enforced by awaited HTML confirmations, not by the launch context.
  const ui = new ScriptableUI({ qrHDRStore: {
    read: () => Keychain.contains(QR_HDR_KEY) ? Keychain.get(QR_HDR_KEY) : null,
    write: value => Keychain.set(QR_HDR_KEY, value),
  } });
  try {
    await ui.start();
    const vault = new Vault({ read: () => Keychain.contains(VAULT_KEY) ? Keychain.get(VAULT_KEY) : null, write: value => Keychain.set(VAULT_KEY, value) });
    const transport = new Transport(vault, url => new Request(url), {
      isClosed: () => ui.closed,
      onRetry: () => ui.setStatus('连接不稳定，正在重试（1/1）…'),
    });
    const api = new API(transport);
    const auth = new Auth(transport, vault, ui, encryptPassword);
    const controller = new Controller(api, ui, vault);
    while (true) {
      const action = await ui.choose('马池口助手', '',
        ['附近班次', '按日期查询', '我的预约', '待核实提交', '重新登录 / 更换账号', '清除登录信息'], x => x);
      if (!action) break;
      try {
        if (action === '清除登录信息') {
          if (await ui.confirm('清除保存的登录信息？', '移除本脚本保存的账号、密码和会话 Cookie。待核实提交记录会保留以防重复预约。', '清除', true)) {
            vault.forget(); transport.jar = new CookieJar();
            await ui.message('已清除', '下次查询将要求重新输入账号和密码。');
          }
          continue;
        }
        if (action === '重新登录 / 更换账号') {
          await auth.login(true); await ui.message('登录成功', '账号和会话已保存至 Keychain。'); continue;
        }
        if (action === '我的预约') { await controller.myReservations(await auth.read(() => api.reservations())); continue; }
        if (action === '待核实提交') { await controller.resolvePending(() => auth.read(() => api.reservations())); continue; }
        let trips, snapshot;
        if (action === '附近班次') {
          const now = Date.now();
          const dates = [...new Set([beijingDate(now - DEFAULTS.previousMinutes * 60000), beijingDate(now), beijingDate(now + DEFAULTS.nextMinutes * 60000)])];
          snapshot = await auth.read(() => readTimetable(api, dates));
          trips = nearby(snapshot.trips, Date.now());
        } else {
          const date = await ui.input('查询日期', '格式 YYYY-MM-DD，例如 ' + beijingDate(), beijingDate());
          if (date === null) continue;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || normalizeDate(date) !== date) throw new AppError('请输入有效日期（YYYY-MM-DD）。');
          snapshot = await auth.read(() => readTimetable(api, [date]));
          trips = snapshot.trips.filter(t => t.date === date && t.departure > Date.now());
        }
        const reservations = snapshot.reservations;
        trips = trips.filter(t => matchingReservations(t, reservations).length || t.margin > 0 || (t.departure <= Date.now() && t.date === beijingDate()));
        await controller.selectTrip(trips, reservations);
      } catch (e) {
        if (ui.closed || ui.failed) break;
        if (e.code === 'CANCEL') continue;
        if (e.code === 'AUTH') {
          transport.jar.clear('wproc.pku.edu.cn'); transport.persist();
          await ui.message('需要重新认证', '再次选择查询时将重新登录。刚才的预约操作不会自动重放。');
        } else await ui.message('未完成', e instanceof AppError ? e.message : '运行出现异常，请重启脚本后重试；若刚才提交了预约，请先核实“我的预约”。');
      }
    }
  } catch (e) {
    if (!ui.closed && !ui.failed) {
      if (ui.started) await ui.message('无法启动', e instanceof AppError ? e.message : '请检查 Scriptable 的 Keychain 权限和网络。');
      else console.error('HTML 界面未能加载，请重新运行脚本。');
    }
  } finally {
    try { await ui.finish(); } finally { Script.complete(); }
  }
}

// CommonJS is only for local offline tests. Scriptable executes the generated footer.
if (typeof module !== 'undefined') module.exports = { AppError, BusinessError, Cancelled, CookieJar, Vault, Transport, Auth, API, Controller, ScriptableUI, ScreenBrightness,
  normalizeSchedules, normalizeReservations, matchingReservations, nearby, beijingDate, normalizeDate, form, parseURL, resolveRedirect, runScriptable, encryptPassword, settledReads, readTimetable, withTimeout, retryableRead };

await runScriptable();
